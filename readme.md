# 🔥 Solana Balance Burner

Emergency tool to quickly drain a compromised Solana wallet's SOL and SPL tokens to a secure address.

## ⚡ Features

- **Real-time Monitoring**: WebSocket or HTTP polling for instant detection
- **SOL Transfer**: Burns all SOL to secure wallet
- **Token Support**: Automatically transfers all SPL tokens
- **NFT Support**: Can transfer NFTs (SPL tokens with metadata)
- **Priority Fees**: Configurable priority fees for fast confirmation
- **Batch Processing**: Efficient batch token transfers
- **Emergency Mode**: One-click drain of all assets
- **Multiple Networks**: Supports mainnet, devnet, and testnet

## 📦 Installation

```bash
# Install dependencies
npm install

# Or with yarn
yarn install
```

## 🚀 Quick Start

### 1. Configure Environment

Create a `.env` file:

```bash
# Network
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_WS_URL=wss://api.mainnet-beta.solana.com

# Wallet (base58 format from Phantom/Solflare)
PRIVATE_KEY=your_private_key_here

# Target secure wallet
TARGET_ADDRESS=your_secure_wallet_public_key

# Settings
USE_WEBSOCKET=true
BURN_TOKENS=true
PRIORITY_FEE=10000
```

### 2. Run the Monitor

```bash
# Start monitoring
npm start

# Or use CLI mode
npm run cli
```

### 3. Emergency Drain

```bash
# Instantly drain all assets
npm run emergency
```

## 🎯 Usage Examples

### Basic Monitoring

```javascript
const { SolanaBalanceBurner } = require('./solana_burner.js');

const burner = new SolanaBalanceBurner();
burner.setWallet(); // Uses PRIVATE_KEY from .env
burner.startMonitoring(); // Uses TARGET_ADDRESS from .env
```

### Manual Burn

```javascript
const burner = new SolanaBalanceBurner();
burner.setWallet('your_private_key');

// Burn SOL only
await burner.burnSOL('target_wallet_address');

// Burn all tokens
await burner.burnAllTokens('target_wallet_address');

// Emergency burn everything
await burner.emergencyBurnAll('target_wallet_address');
```

### Custom Configuration

```javascript
const config = {
    rpcUrl: 'https://mainnet.helius-rpc.com/?api-key=YOUR_KEY',
    priorityFee: 50000, // Higher priority
    useWebSocket: true,
    burnTokens: true,
    minimumBalance: 0.002, // Keep more for fees
};

const burner = new SolanaBalanceBurner(config);
```

### Check Balance and Tokens

```bash
# Check SOL balance
npm run check-balance

# Check all token accounts
npm run check-tokens
```

## 🔧 Configuration Options

### Network Settings

| Variable | Description | Default |
|----------|-------------|---------|
| `SOLANA_RPC_URL` | RPC endpoint URL | `https://api.mainnet-beta.solana.com` |
| `SOLANA_WS_URL` | WebSocket endpoint | `wss://api.mainnet-beta.solana.com` |
| `COMMITMENT` | Confirmation level | `confirmed` |

### Monitoring Settings

| Variable | Description | Default |
|----------|-------------|---------|
| `USE_WEBSOCKET` | Enable WebSocket monitoring | `true` |
| `RECHECK_INTERVAL` | Polling interval (ms) | `3000` |
| `BURN_THRESHOLD` | Minimum SOL to trigger | `0.01` |

### Transaction Settings

| Variable | Description | Default |
|----------|-------------|---------|
| `PRIORITY_FEE` | Priority fee (microlamports) | `10000` |
| `COMPUTE_UNIT_LIMIT` | Compute unit limit | `200000` |
| `MAX_RETRIES` | Transaction retry attempts | `3` |
| `MINIMUM_BALANCE` | Reserve for fees (SOL) | `0.001` |

### Token Settings

| Variable | Description | Default |
|----------|-------------|---------|
| `BURN_TOKENS` | Transfer SPL tokens | `true` |
| `BURN_NFTS` | Transfer NFTs | `true` |
| `BATCH_SIZE` | Parallel transfers | `5` |

## 🌐 RPC Providers

### Free (Rate Limited)
```env
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
```

### Helius (Recommended)
```env
SOLANA_RPC_URL=https://mainnet.helius-rpc.com/?api-key=YOUR_KEY
SOLANA_WS_URL=wss://mainnet.helius-rpc.com/?api-key=YOUR_KEY
```

### QuickNode
```env
SOLANA_RPC_URL=https://your-endpoint.solana-mainnet.quiknode.pro/token/
```

### Alchemy
```env
SOLANA_RPC_URL=https://solana-mainnet.g.alchemy.com/v2/YOUR_KEY
```

## 🔐 Private Key Formats

### Base58 (Phantom, Solflare)
```env
PRIVATE_KEY=5J7z8K9mN2pQ3rS4tU5vW6xY7zA8bC9dE0fF1gG2hH3iI4jJ5kK6lL7mM8nN9oO0pP
```

### JSON Array (solana-keygen)
```env
PRIVATE_KEY=[123,45,67,89,101,112,...]
```

## 📊 CLI Interface

When running in CLI mode (`npm run cli`):

```
1. Initialize wallet
2. Check SOL balance
3. Check token accounts
4. Burn SOL
5. Burn all tokens
6. Start monitoring
7. Emergency burn all
8. Network stats
9. Exit
```

## 🚨 Emergency Mode

Emergency mode executes the fastest possible drain:

```javascript
await burner.emergencyBurnAll();
```

This will:
1. Stop all monitoring
2. Transfer all SPL tokens (parallel)
3. Transfer all SOL
4. Use maximum priority fees

## 🧪 Testing on Devnet

```bash
# Use devnet
npm run devnet

# Or set in .env
SOLANA_RPC_URL=https://api.devnet.solana.com
```

Get devnet SOL from faucet:
```bash
solana airdrop 2 YOUR_ADDRESS --url devnet
```

## 📈 Monitoring Output

```
✅ Connected to Solana
📡 Solana Version: 1.17.0
🔑 Wallet loaded: ABC...XYZ
💰 Balance: 1.234567 SOL
📊 Found 5 token accounts

👀 Starting balance monitoring...
🔌 Using WebSocket monitoring
📡 Subscribed to account: ABC...XYZ

💰 Balance: 2.500000 SOL - Triggering burn!
🔥 Starting SOL burn to DEF...UVW
📤 Sending 2.498500 SOL
✅ Transaction confirmed: 5a7b8c9d...
```

## ⚠️ Security Best Practices

1. **Never commit `.env`** - Add to `.gitignore`
2. **Test on devnet first** - Always test before mainnet
3. **Use separate wallets** - Don't use your main wallet
4. **Verify target address** - Double-check before running
5. **Monitor fees** - High priority fees cost more
6. **Keep minimum balance** - For rent exemption (~0.002 SOL)
7. **Secure private keys** - Use hardware wallets when possible

## 🐛 Troubleshooting

### "Insufficient funds for transaction"
- Increase `MINIMUM_BALANCE` in `.env`
- Check if wallet has enough SOL for fees

### "Transaction timeout"
- Increase `PRIORITY_FEE` for faster confirmation
- Check RPC provider status
- Switch to paid RPC provider

### "Rate limited"
- Use a paid RPC provider
- Decrease `RECHECK_INTERVAL`
- Enable `USE_WEBSOCKET`

### "Invalid private key format"
- Check if using correct format (base58 or JSON array)
- Remove any extra spaces or quotes
- Verify key is from correct network

### "Token account not found"
- Target wallet may need associated token account
- Tool will attempt to create if needed
- Ensure target wallet is initialized

## 📝 Transaction Fees

- **Base fee**: ~0.000005 SOL per signature
- **Priority fee**: Configurable (microlamports)
- **Rent exemption**: ~0.00203928 SOL per token account
- **Compute units**: Charged based on usage

Example costs:
- Transfer SOL: ~0.000005 SOL + priority fee
- Transfer 10 tokens: ~0.00005 SOL + priority fees

## 🔗 Useful Links

- [Solana Documentation](https://docs.solana.com/)
- [Solscan (Explorer)](https://solscan.io/)
- [Helius RPC](https://www.helius.dev/)
- [QuickNode](https://www.quicknode.com/)
- [Alchemy](https://www.alchemy.com/solana)

## 📄 License

MIT

## ⚠️ Disclaimer

This tool is for emergency use only when a wallet is compromised. Use at your own risk. Always test on devnet first. The authors are not responsible for any loss of funds.

## 🤝 Contributing

Contributions are welcome! Please ensure all PRs:
- Include tests
- Follow existing code style
- Update documentation
- Test on devnet

## 📞 Support

For issues or questions:
- Open a GitHub issue
- Check existing issues first
- Provide full error messages
- Include network and configuration details
