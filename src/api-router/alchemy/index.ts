import uniqueId from 'lodash/uniqueId.js';

import { withRedisCache } from '../../utils/cache.js';

import { CACHE_TTLS, ETH_TOKEN_SLUG } from './constants.js';
import { fetchApprovals } from './fetchers/approvals.js';
import { fetchTransfers } from './fetchers/transfers.js';
import { fetch } from './queued-fetch-jobs.js';
import { AlchemyQueueJobsInputs, FetchTransactionsResponse } from './types.js';
import { getAlchemyCacheKey, getAlchemyCacheKeyFromObject } from './utils.js';

export { queue as alchemyRequestsQueue } from './queued-fetch-jobs.js';

export async function fetchLastTransferTimestamp(chainId: number, accAddress: string): Promise<string | undefined> {
  const cacheKey = getAlchemyCacheKey('lastTransferTimestamp', chainId, accAddress);

  return withRedisCache(cacheKey, CACHE_TTLS.lastTransferTimestamp, async () => {
    const txReqId = uniqueId('txReqId-');
    const transfers = await fetchTransfers(txReqId, chainId, accAddress);

    return transfers[0]?.metadata.blockTimestamp;
  });
}

export async function fetchTransactions(
  chainId: number,
  accAddress: string,
  contractAddress?: string,
  olderThanBlockHeight?: `${number}`
): Promise<FetchTransactionsResponse> {
  const cacheKey = getAlchemyCacheKey(
    'transactions',
    chainId,
    accAddress,
    contractAddress ?? 'all',
    olderThanBlockHeight ?? 'latest'
  );

  return withRedisCache(cacheKey, CACHE_TTLS.transactions, async () => {
    const txReqId = uniqueId('txReqId-');
    const transfers = await fetchTransfers(txReqId, chainId, accAddress, contractAddress, olderThanBlockHeight);

    if (!transfers.length || contractAddress === ETH_TOKEN_SLUG) {
      return { transfers, approvals: [] };
    }

    const approvals = await fetchApprovals(txReqId, chainId, accAddress, contractAddress, transfers);

    return { transfers, approvals };
  });
}

export function fetchEvmCollectibles(input: Omit<AlchemyQueueJobsInputs['nftsForOwner'], 'nftsReqId'>) {
  const cacheKey = getAlchemyCacheKeyFromObject('nftsForOwner', input, [
    'chainId',
    'accAddress',
    'contractAddresses',
    'withMetadata',
    'orderBy',
    'pageKey',
    'excludeFilters',
    'includeFilters',
    'spamConfidenceLevel'
  ]);

  return withRedisCache(cacheKey, CACHE_TTLS.nftsForOwner, () => {
    const nftsReqId = uniqueId('nftsReqId-');

    return fetch('nftsForOwner', { nftsReqId, ...input });
  });
}

export function fetchEvmCollectiblesContracts(input: Omit<AlchemyQueueJobsInputs['contractsForOwner'], 'nftsReqId'>) {
  const cacheKey = getAlchemyCacheKeyFromObject('contractsForOwner', input, [
    'chainId',
    'accAddress',
    'orderBy',
    'pageKey',
    'excludeFilters',
    'includeFilters',
    'spamConfidenceLevel'
  ]);

  return withRedisCache(cacheKey, CACHE_TTLS.contractsForOwner, () => {
    const nftsReqId = uniqueId('nftsReqId-');

    return fetch('contractsForOwner', { nftsReqId, ...input });
  });
}
