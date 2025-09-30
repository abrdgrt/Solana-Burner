const {
    Connection,
    Keypair,
    LAMPORTS_PER_SOL,
    PublicKey,
    SystemProgram,
    Transaction,
    sendAndConfirmTransaction,
    TransactionInstruction,
} = require('@solana/web3.js');
const {
    getAssociatedTokenAddress,
    createTransferInstruction,
    TOKEN_PROGRAM_ID,
    getAccount,
} = require('@solana/spl-token');
const bs58 = require('bs58');
const readline = require('readline');
require('dotenv').config();

class SolanaBalanceBurner {
    constructor(config = {}) {
        // Load configuration from environment variables
        this.config = {
            // Network configuration
            rpcUrl: config.rpcUrl || process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
            wsUrl: config.wsUrl || process.env.SOLANA_WS_URL,
            commitment: config.commitment || process.env.COMMITMENT || 'confirmed',
            
            // Monitoring configuration
            recheckInterval: config.recheckInterval || parseInt(process.env.RECHECK_INTERVAL) || 3000,
            useWebSocket: config.useWebSocket !== undefined ? config.useWebSocket : (process.env.USE_WEBSOCKET === 'true'),
            
            // Transaction optimization
            priorityFee: config.priorityFee || parseInt(process.env.PRIORITY_FEE) || 10000, // microlamports
            computeUnitLimit: config.computeUnitLimit || parseInt(process.env.COMPUTE_UNIT_LIMIT) || 200000,
            
            // Security
            minimumBalance: config.minimumBalance || parseFloat(process.env.MINIMUM_BALANCE) || 0.001, // SOL for rent + fees
            
            // Performance
            batchSize: config.batchSize || parseInt(process.env.BATCH_SIZE) || 5,
            maxRetries: config.maxRetries || parseInt(process.env.MAX_RETRIES) || 3,
            
            // Wallet configuration
            privateKey: config.privateKey || process.env.PRIVATE_KEY,
            targetAddress: config.targetAddress || process.env.TARGET_ADDRESS,
            
            // Token burning
            burnTokens: config.burnTokens !== undefined ? config.burnTokens : (process.env.BURN_TOKENS === 'true'),
            burnNFTs: config.burnNFTs !== undefined ? config.burnNFTs : (process.env.BURN_NFTS === 'true'),
        };
        
        this.connection = null;
        this.keypair = null;
        this.targetPublicKey = null;
        this.isMonitoring = false;
        this.isEmergencyMode = false;
        this.pendingTxs = new Map();
        this.wsSubscription = null;
        
        this.validateConfig();
        this.init();
    }
    
    validateConfig() {
        if (!this.config.rpcUrl) {
            throw new Error('SOLANA_RPC_URL is required');
        }
        
        if (this.config.useWebSocket && !this.config.wsUrl) {
            console.warn('⚠️ WebSocket enabled but SOLANA_WS_URL not provided, falling back to HTTP polling');
            this.config.useWebSocket = false;
        }
    }
    
    async init() {
        try {
            // Initialize connection
            this.connection = new Connection(
                this.config.rpcUrl,
                {
                    commitment: this.config.commitment,
                    wsEndpoint: this.config.wsUrl,
                }
            );
            
            // Test connection
            const version = await this.connection.getVersion();
            console.log('✅ Connected to Solana');
            console.log(`📡 Solana Version: ${version['solana-core']}`);
            console.log(`🔗 Commitment: ${this.config.commitment}`);
            
            // Initialize target address if provided
            if (this.config.targetAddress) {
                this.targetPublicKey = new PublicKey(this.config.targetAddress);
            }
        } catch (error) {
            console.error('❌ Failed to initialize connection:', error.message);
            throw error;
        }
    }
    
    setWallet(privateKey = null) {
        try {
            const key = privateKey || this.config.privateKey;
            if (!key) {
                throw new Error('Private key not provided');
            }
            
            // Support both base58 and array formats
            let secretKey;
            if (typeof key === 'string') {
                // Try base58 decode
                try {
                    secretKey = bs58.decode(key);
                } catch {
                    // Try JSON array format
                    secretKey = Uint8Array.from(JSON.parse(key));
                }
            } else {
                secretKey = Uint8Array.from(key);
            }
            
            this.keypair = Keypair.fromSecretKey(secretKey);
            console.log(`🔑 Wallet loaded: ${this.keypair.publicKey.toString()}`);
            return true;
        } catch (error) {
            console.error('❌ Invalid private key:', error.message);
            return false;
        }
    }
    
    async getBalance() {
        if (!this.keypair) throw new Error('Wallet not initialized');
        const balance = await this.connection.getBalance(this.keypair.publicKey);
        return balance / LAMPORTS_PER_SOL;
    }
    
    async getTokenAccounts() {
        if (!this.keypair) throw new Error('Wallet not initialized');
        
        try {
            const tokenAccounts = await this.connection.getParsedTokenAccountsByOwner(
                this.keypair.publicKey,
                { programId: TOKEN_PROGRAM_ID }
            );
            
            return tokenAccounts.value.map(account => ({
                pubkey: account.pubkey.toString(),
                mint: account.account.data.parsed.info.mint,
                amount: account.account.data.parsed.info.tokenAmount.uiAmount,
                decimals: account.account.data.parsed.info.tokenAmount.decimals,
                owner: account.account.data.parsed.info.owner,
            }));
        } catch (error) {
            console.error('⚠️ Failed to fetch token accounts:', error.message);
            return [];
        }
    }
    
    async createPriorityFeeInstruction() {
        if (this.config.priorityFee <= 0) return null;
        
        // Create compute budget instructions for priority fees
        const modifyComputeUnits = SystemProgram.transfer({
            fromPubkey: this.keypair.publicKey,
            toPubkey: this.keypair.publicKey,
            lamports: 0,
        });
        
        return modifyComputeUnits;
    }
    
    async burnSOL(targetAddress = null) {
        if (!this.keypair) throw new Error('Wallet not initialized');
        
        const target = targetAddress ? new PublicKey(targetAddress) : this.targetPublicKey;
        if (!target) throw new Error('Target address not set');
        
        console.log(`🔥 Starting SOL burn to ${target.toString()}`);
        
        try {
            const balance = await this.connection.getBalance(this.keypair.publicKey);
            const balanceInSOL = balance / LAMPORTS_PER_SOL;
            
            console.log(`💰 Current balance: ${balanceInSOL.toFixed(6)} SOL`);
            
            // Get recent blockhash
            const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash();
            
            // Create transaction
            const transaction = new Transaction({
                feePayer: this.keypair.publicKey,
                blockhash: blockhash,
                lastValidBlockHeight: lastValidBlockHeight,
            });
            
            // Estimate transaction fee
            const feeEstimate = 5000; // Base fee in lamports
            const rentExemptAmount = this.config.minimumBalance * LAMPORTS_PER_SOL;
            
            // Calculate amount to send (balance - fees - rent exempt)
            const amountToSend = balance - feeEstimate - rentExemptAmount;
            
            if (amountToSend <= 0) {
                throw new Error('Insufficient balance to cover fees');
            }
            
            // Add transfer instruction
            transaction.add(
                SystemProgram.transfer({
                    fromPubkey: this.keypair.publicKey,
                    toPubkey: target,
                    lamports: amountToSend,
                })
            );
            
            console.log(`📤 Sending ${(amountToSend / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
            console.log(`💸 Estimated fee: ${(feeEstimate / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
            
            // Sign and send transaction
            const signature = await sendAndConfirmTransaction(
                this.connection,
                transaction,
                [this.keypair],
                {
                    commitment: this.config.commitment,
                    maxRetries: this.config.maxRetries,
                }
            );
            
            console.log(`✅ Transaction confirmed: ${signature}`);
            console.log(`🔗 View: https://solscan.io/tx/${signature}`);
            
            this.pendingTxs.set(signature, {
                timestamp: Date.now(),
                amount: amountToSend / LAMPORTS_PER_SOL,
                type: 'SOL',
                targetAddress: target.toString(),
            });
            
            return signature;
        } catch (error) {
            console.error('❌ SOL burn failed:', error.message);
            throw error;
        }
    }
    
    async burnToken(tokenMint, targetAddress = null) {
        if (!this.keypair) throw new Error('Wallet not initialized');
        
        const target = targetAddress ? new PublicKey(targetAddress) : this.targetPublicKey;
        if (!target) throw new Error('Target address not set');
        
        try {
            const mintPubkey = new PublicKey(tokenMint);
            
            // Get source token account
            const sourceTokenAccount = await getAssociatedTokenAddress(
                mintPubkey,
                this.keypair.publicKey
            );
            
            // Get destination token account
            const destTokenAccount = await getAssociatedTokenAddress(
                mintPubkey,
                target
            );
            
            // Get token account info
            const accountInfo = await getAccount(this.connection, sourceTokenAccount);
            const amount = accountInfo.amount;
            
            if (amount === 0n) {
                console.log('⚠️ Token account has zero balance');
                return null;
            }
            
            console.log(`🔥 Burning token ${tokenMint.substring(0, 8)}... amount: ${amount.toString()}`);
            
            // Get recent blockhash
            const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash();
            
            // Create transaction
            const transaction = new Transaction({
                feePayer: this.keypair.publicKey,
                blockhash: blockhash,
                lastValidBlockHeight: lastValidBlockHeight,
            });
            
            // Check if destination account exists, if not create it
            try {
                await getAccount(this.connection, destTokenAccount);
            } catch {
                // Account doesn't exist, we'll let the transfer fail or handle it
                console.log('⚠️ Destination token account may need to be created');
            }
            
            // Add transfer instruction
            transaction.add(
                createTransferInstruction(
                    sourceTokenAccount,
                    destTokenAccount,
                    this.keypair.publicKey,
                    amount
                )
            );
            
            // Sign and send
            const signature = await sendAndConfirmTransaction(
                this.connection,
                transaction,
                [this.keypair],
                {
                    commitment: this.config.commitment,
                    maxRetries: this.config.maxRetries,
                }
            );
            
            console.log(`✅ Token transfer confirmed: ${signature}`);
            
            return signature;
        } catch (error) {
            console.error(`❌ Token burn failed for ${tokenMint}:`, error.message);
            return null;
        }
    }
    
    async burnAllTokens(targetAddress = null) {
        if (!this.config.burnTokens) {
            console.log('⚠️ Token burning is disabled in config');
            return;
        }
        
        console.log('🔥 Starting to burn all tokens...');
        
        const tokenAccounts = await this.getTokenAccounts();
        
        if (tokenAccounts.length === 0) {
            console.log('✅ No tokens found to burn');
            return;
        }
        
        console.log(`📊 Found ${tokenAccounts.length} token accounts`);
        
        const results = [];
        
        for (const account of tokenAccounts) {
            if (account.amount > 0) {
                console.log(`\n💎 Token: ${account.mint.substring(0, 8)}...`);
                console.log(`   Amount: ${account.amount}`);
                
                const signature = await this.burnToken(account.mint, targetAddress);
                results.push({
                    mint: account.mint,
                    signature,
                    success: !!signature,
                });
                
                // Small delay between transfers
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }
        
        const successful = results.filter(r => r.success).length;
        console.log(`\n✅ Burned ${successful}/${tokenAccounts.length} tokens successfully`);
        
        return results;
    }
    
    async emergencyBurnAll(targetAddress = null) {
        console.log('🚨 EMERGENCY BURN MODE ACTIVATED');
        this.isEmergencyMode = true;
        
        try {
            this.stopMonitoring();
            
            // Burn all tokens first
            if (this.config.burnTokens) {
                console.log('\n🔥 Phase 1: Burning all tokens...');
                await this.burnAllTokens(targetAddress);
            }
            
            // Then burn SOL
            console.log('\n🔥 Phase 2: Burning SOL...');
            await this.burnSOL(targetAddress);
            
            console.log('\n✅ Emergency burn completed!');
        } catch (error) {
            console.error('❌ Emergency burn failed:', error.message);
            throw error;
        } finally {
            this.isEmergencyMode = false;
        }
    }
    
    startMonitoring(targetAddress = null, options = {}) {
        if (this.isMonitoring) {
            console.log('⚠️ Already monitoring');
            return;
        }
        
        const target = targetAddress || this.config.targetAddress;
        if (!target) {
            throw new Error('Target address not provided');
        }
        
        this.isMonitoring = true;
        console.log('👀 Starting balance monitoring...');
        
        if (this.config.useWebSocket && this.config.wsUrl) {
            this.startWebSocketMonitoring(target, options);
        } else {
            this.startPollingMonitoring(target, options);
        }
    }
    
    startWebSocketMonitoring(targetAddress, options = {}) {
        console.log('🔌 Using WebSocket monitoring');
        
        // Subscribe to account changes
        this.wsSubscription = this.connection.onAccountChange(
            this.keypair.publicKey,
            async (accountInfo, context) => {
                if (!this.isMonitoring) return;
                
                console.log(`📥 Balance change detected at slot ${context.slot}`);
                await this.checkAndBurn(targetAddress, options);
            },
            this.config.commitment
        );
        
        console.log(`📡 Subscribed to account: ${this.keypair.publicKey.toString()}`);
    }
    
    startPollingMonitoring(targetAddress, options = {}) {
        console.log(`🔄 Using HTTP polling every ${this.config.recheckInterval}ms`);
        
        const poll = async () => {
            if (!this.isMonitoring) return;
            
            try {
                await this.checkAndBurn(targetAddress, options);
            } catch (error) {
                console.error('❌ Monitoring error:', error.message);
            }
            
            setTimeout(poll, this.config.recheckInterval);
        };
        
        poll();
    }
    
    async checkAndBurn(targetAddress, options = {}) {
        const balance = await this.getBalance();
        const threshold = options.threshold || this.config.minimumBalance;
        
        if (balance > threshold) {
            console.log(`💰 Balance: ${balance.toFixed(6)} SOL - Triggering burn!`);
            
            if (this.config.burnTokens) {
                await this.burnAllTokens(targetAddress);
            }
            
            await this.burnSOL(targetAddress);
        }
    }
    
    stopMonitoring() {
        this.isMonitoring = false;
        
        if (this.wsSubscription) {
            this.connection.removeAccountChangeListener(this.wsSubscription);
            this.wsSubscription = null;
        }
        
        console.log('⏹️ Monitoring stopped');
    }
    
    async getNetworkStats() {
        const slot = await this.connection.getSlot();
        const blockTime = await this.connection.getBlockTime(slot);
        const epoch = await this.connection.getEpochInfo();
        
        return {
            network: this.config.rpcUrl.includes('devnet') ? 'devnet' : 
                     this.config.rpcUrl.includes('testnet') ? 'testnet' : 'mainnet-beta',
            currentSlot: slot,
            blockTime: new Date(blockTime * 1000).toISOString(),
            epoch: epoch.epoch,
            balance: this.keypair ? `${(await this.getBalance()).toFixed(6)} SOL` : 'N/A',
        };
    }
}

// CLI Interface
class SolanaBalanceBurnerCLI {
    constructor() {
        this.burner = null;
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });
    }
    
    async start() {
        console.log('🔥 Solana Balance Burner v1.0');
        console.log('================================');
        
        await this.showMenu();
    }
    
    async showMenu() {
        console.log('\nAvailable commands:');
        console.log('1. Initialize wallet');
        console.log('2. Check SOL balance');
        console.log('3. Check token accounts');
        console.log('4. Burn SOL');
        console.log('5. Burn all tokens');
        console.log('6. Start monitoring');
        console.log('7. Emergency burn all');
        console.log('8. Network stats');
        console.log('9. Exit');
        
        this.rl.question('\nSelect option: ', async (answer) => {
            await this.handleCommand(answer.trim());
        });
    }
    
    async handleCommand(command) {
        try {
            switch (command) {
                case '1':
                    await this.initializeWallet();
                    break;
                case '2':
                    await this.checkBalance();
                    break;
                case '3':
                    await this.checkTokens();
                    break;
                case '4':
                    await this.burnSOL();
                    break;
                case '5':
                    await this.burnTokens();
                    break;
                case '6':
                    await this.startMonitoring();
                    break;
                case '7':
                    await this.emergencyBurn();
                    break;
                case '8':
                    await this.showStats();
                    break;
                case '9':
                    process.exit(0);
                    break;
                default:
                    console.log('❌ Invalid option');
            }
        } catch (error) {
            console.error('❌ Error:', error.message);
        }
        
        await this.showMenu();
    }
    
    async initializeWallet() {
        this.rl.question('Enter private key (base58 or JSON array): ', (privateKey) => {
            if (!this.burner) {
                this.burner = new SolanaBalanceBurner();
            }
            this.burner.setWallet(privateKey);
        });
    }
    
    async checkBalance() {
        if (!this.burner?.keypair) {
            console.log('❌ Wallet not initialized');
            return;
        }
        
        const balance = await this.burner.getBalance();
        console.log(`💰 SOL Balance: ${balance.toFixed(6)} SOL`);
    }
    
    async checkTokens() {
        if (!this.burner?.keypair) {
            console.log('❌ Wallet not initialized');
            return;
        }
        
        const tokens = await this.burner.getTokenAccounts();
        console.log(`\n📊 Found ${tokens.length} token accounts:\n`);
        tokens.forEach((token, i) => {
            console.log(`${i + 1}. Mint: ${token.mint.substring(0, 12)}...`);
            console.log(`   Amount: ${token.amount}`);
            console.log(`   Decimals: ${token.decimals}\n`);
        });
    }
    
    async showStats() {
        if (!this.burner) {
            this.burner = new SolanaBalanceBurner();
        }
        
        const stats = await this.burner.getNetworkStats();
        console.log('\n📊 Network Statistics:');
        console.log(`Network: ${stats.network}`);
        console.log(`Current Slot: ${stats.currentSlot}`);
        console.log(`Epoch: ${stats.epoch}`);
        console.log(`Balance: ${stats.balance}`);
    }
}

// Main function
async function main() {
    try {
        const burner = new SolanaBalanceBurner();
        
        if (!burner.setWallet()) {
            console.error('❌ Failed to initialize wallet');
            return;
        }
        
        const targetAddress = burner.config.targetAddress;
        if (!targetAddress) {
            console.error('❌ TARGET_ADDRESS not set');
            return;
        }
        
        const stats = await burner.getNetworkStats();
        console.log(`\n✅ Solana Balance Burner initialized`);
        console.log(`📡 Network: ${stats.network}`);
        console.log(`🎯 Target: ${targetAddress}`);
        console.log(`⚡ Mode: ${burner.config.useWebSocket ? 'WebSocket' : 'HTTP Polling'}`);
        
        burner.startMonitoring(targetAddress);
        
        console.log('\n🔥 Monitoring active - Press Ctrl+C to stop\n');
        
        global.activeBurner = burner;
    } catch (error) {
        console.error('❌ Startup failed:', error.message);
    }
}

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down...');
    if (global.activeBurner) {
        global.activeBurner.stopMonitoring();
    }
    process.exit(0);
});

// Start CLI if run directly
if (require.main === module) {
    const args = process.argv.slice(2);
    
    if (args.includes('--cli')) {
        const cli = new SolanaBalanceBurnerCLI();
        cli.start().catch(console.error);
    } else {
        main().catch(console.error);
    }
}

module.exports = { SolanaBalanceBurner, SolanaBalanceBurnerCLI };
