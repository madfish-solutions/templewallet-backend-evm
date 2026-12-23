import { AssetTransfersWithMetadataResult, Log } from '@temple-wallet/alchemy-sdk';
import uniq from 'lodash/uniq.js';

import {
  APPROVALS_REQUESTS_LIMIT_PER_TXS_REQUEST,
  BLOCK_RANGE_ERROR_REGEX,
  GAS_CATEGORIES,
  GET_LOGS_MAX_BLOCK_RANGE
} from '../constants.js';
import { fetch } from '../queued-fetch-jobs.js';

interface BlockRange {
  fromBlock: number;
  toBlock: number;
}

export async function fetchApprovals(
  txReqId: string,
  chainId: number,
  accAddress: string,
  contractAddress: string | undefined,
  transfers: AssetTransfersWithMetadataResult[]
): Promise<Log[]> {
  const sendBlocks = getTokenSendBlocks(transfers, accAddress);

  const fetchInRanges = async (maxRangeSize: number) => {
    const chunks = await Promise.all(
      groupBlocksIntoRanges(sendBlocks, maxRangeSize).map(({ fromBlock, toBlock }) =>
        fetch('approvals', {
          txReqId,
          chainId,
          accAddress,
          contractAddress,
          toBlock: `0x${toBlock.toString(16)}`,
          fromBlock: `0x${fromBlock.toString(16)}`
        })
      )
    );

    return chunks.flat();
  };

  try {
    return await fetchInRanges(GET_LOGS_MAX_BLOCK_RANGE);
  } catch (e) {
    const chainMaxRangeSize = getMaxRangeSizeFromError(e);

    if (chainMaxRangeSize === undefined || chainMaxRangeSize >= GET_LOGS_MAX_BLOCK_RANGE) throw e;

    return await fetchInRanges(chainMaxRangeSize);
  }
}

function getTokenSendBlocks(transfers: AssetTransfersWithMetadataResult[], accAddress: string) {
  const accAddressLowercased = accAddress.toLowerCase();

  return transfers
    .filter(({ from, category }) => from.toLowerCase() === accAddressLowercased && !GAS_CATEGORIES.includes(category))
    .map(({ blockNum }) => Number(blockNum));
}

function groupBlocksIntoRanges(blocks: number[], maxRangeSize: number) {
  const ranges: BlockRange[] = [];

  for (const block of uniq(blocks).sort((a, b) => b - a)) {
    const lastRange = ranges.at(-1);

    if (lastRange && lastRange.toBlock - block < maxRangeSize) {
      lastRange.fromBlock = block;
    } else if (ranges.length < APPROVALS_REQUESTS_LIMIT_PER_TXS_REQUEST) {
      ranges.push({ fromBlock: block, toBlock: block });
    } else {
      break;
    }
  }

  return ranges;
}

function getMaxRangeSizeFromError(error: unknown) {
  if (!(error instanceof Error)) return undefined;

  const rawSize = error.message.match(BLOCK_RANGE_ERROR_REGEX)?.at(1);
  const size = rawSize === undefined ? NaN : parseInt(rawSize, 10);

  return size > 0 ? size : undefined;
}
