import { type Abi, type Address } from "viem";
import daoAbi from "./abis/dao";

type TContracts = Record<
  string,
  {
    address: Address;
    abi: Abi;
  }
>;

const contracts = {
  dao: {
    address: "0x389c7aF690CaD99f2FB604B2fe4c5b4bff9EFF2e",
    abi: daoAbi,
  },
} as const satisfies TContracts;

export default contracts;