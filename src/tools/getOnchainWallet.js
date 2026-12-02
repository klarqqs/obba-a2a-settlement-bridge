import { agentAddress } from '../payments/hsp.js';

const EXPLORER = 'https://testnet-explorer.hskchain.net/address/';

export const schema = {
  type: 'function',
  function: {
    name: 'get_onchain_wallet',
    description: 'Return the Obba HSK Chain Testnet settlement wallet address and explorer link. Call this when the user asks for their wallet address on chain.',
    parameters: { type: 'object', properties: {} }
  }
};

export function getOnchainWallet() {
  const address = agentAddress();
  return {
    address,
    network: 'HSK Chain Testnet',
    chainId: 133,
    explorerUrl: `${EXPLORER}${address}`
  };
}
