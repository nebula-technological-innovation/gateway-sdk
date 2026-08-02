# @nebula/gateway-sdk

SDK for interacting with the Nebula Gateway API.

## Installation

```bash
pnpm install @nebula/gateway-sdk
```

## Usage

```typescript
import { NebulaGateway } from '@nebula/gateway-sdk';

// Initialize the gateway client
const gateway = new NebulaGateway({
  apiKey: 'your-api-key',
  baseUrl: 'https://api.nebula.ai'
});

// Make API calls
const response = await gateway.models.list();
```

## Development

```bash
pnpm install
pnpm build
pnpm test
```