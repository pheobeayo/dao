import { useState, useEffect, useMemo } from 'react';
import { useAccount, useReadContract, useSimulateContract, useWriteContract } from 'wagmi';
import { formatEther, parseEther, zeroAddress } from 'viem';
import { waitForTransactionReceipt } from 'viem/actions';
import { client } from '../config';
import contracts from '../contracts';
import { getParsedError } from '../utils';
import { ConnectButton } from '@rainbow-me/rainbowkit';


const ProposalState = {
  FOR: 0,
  AGAINST: 1,
  ABSTAIN: 2
} as const;

type ProposalStateType = typeof ProposalState[keyof typeof ProposalState];

interface Proposal {
  id: number;
  description: string;
  recipient: string;
  amount: bigint;
  deadline: number;
  executed: boolean;
}

const Main = () => {
  const [selectedTab, setSelectedTab] = useState('proposals');
  const [recipientInput, setRecipientInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [proposalIdInput, setProposalIdInput] = useState('');
  const [voteState, setVoteState] = useState<ProposalStateType>(ProposalState.FOR);
  const [commentInput, setCommentInput] = useState('');
  const [memberAddressInput, setMemberAddressInput] = useState('');
  const [proposals, setProposals] = useState<Proposal[]>([]);

  const { address: connectedAccount } = useAccount();
  const { writeContractAsync, isPending: isTransactionLoading } = useWriteContract();

  const parsedAmount = useMemo(() => {
    try {
      return parseEther(amountInput || '0');
    } catch {
      return BigInt(0);
    }
  }, [amountInput]);

  const parsedProposalId = useMemo(() => {
    try {
      return BigInt(proposalIdInput || '0');
    } catch {
      return BigInt(0);
    }
  }, [proposalIdInput]);

  // Contract reads
  const { data: proposalCount, refetch: refetchProposalCount } = useReadContract({
    ...contracts.dao,
    functionName: 'proposalCount',
  });

  const { data: admin, refetch: refetchAdmin } = useReadContract({
    ...contracts.dao,
    functionName: 'admin',
  });

  const { data: isMember, refetch: refetchIsMember } = useReadContract({
    ...contracts.dao,
    functionName: 'isMember',
    args: [connectedAccount ?? zeroAddress],
  });

  const { data: daoToken, refetch: refetchDaoToken } = useReadContract({
    ...contracts.dao,
    functionName: 'daoToken',
  });

  // Contract simulations with proper type assertions
  const { data: simulateCreateProposal, error: simulateCreateProposalError, isLoading: isLoadingCreateProposal } = useSimulateContract({
    ...contracts.dao,
    functionName: 'createProposal',
    args: [(recipientInput || zeroAddress) as `0x${string}`, parsedAmount, descriptionInput],
  });

  const { data: simulateVote, error: simulateVoteError, isLoading: isLoadingVote } = useSimulateContract({
    ...contracts.dao,
    functionName: 'vote',
    args: [parsedProposalId, voteState, commentInput],
  });

  const { data: simulateAddMember, error: simulateAddMemberError, isLoading: isLoadingAddMember } = useSimulateContract({
    ...contracts.dao,
    functionName: 'addMember',
    args: [(memberAddressInput || zeroAddress) as `0x${string}`],
  });

  const refetchAllVariables = async () => {
    await Promise.all([
      refetchProposalCount(),
      refetchAdmin(),
      refetchIsMember(),
      refetchDaoToken(),
    ]);
  };

  // Error handling for create proposal
  const createProposalError = useMemo((): [boolean, string] => {
    if (!recipientInput || !amountInput || !descriptionInput) return [true, 'Please fill all fields'];
    if (parsedAmount === BigInt(0)) return [true, 'Amount must be greater than 0'];
    if (!isMember) return [true, 'Only members can create proposals'];
    if (!isLoadingCreateProposal && simulateCreateProposalError) {
      return [true, getParsedError(simulateCreateProposalError)];
    }
    return [false, ''];
  }, [recipientInput, amountInput, descriptionInput, parsedAmount, isMember, isLoadingCreateProposal, simulateCreateProposalError]);

  // Error handling for vote
  const voteError = useMemo((): [boolean, string] => {
    if (!proposalIdInput) return [true, 'Please enter proposal ID'];
    if (parsedProposalId === BigInt(0) && proposalIdInput !== '0') return [true, 'Invalid proposal ID'];
    if (!isMember) return [true, 'Only members can vote'];
    if (!isLoadingVote && simulateVoteError) {
      return [true, getParsedError(simulateVoteError)];
    }
    return [false, ''];
  }, [proposalIdInput, parsedProposalId, isMember, isLoadingVote, simulateVoteError]);

  // Error handling for add member
  const addMemberError = useMemo((): [boolean, string] => {
    if (!memberAddressInput) return [true, 'Please enter member address'];
    if (connectedAccount !== admin) return [true, 'Only admin can add members'];
    if (!isLoadingAddMember && simulateAddMemberError) {
      return [true, getParsedError(simulateAddMemberError)];
    }
    return [false, ''];
  }, [memberAddressInput, connectedAccount, admin, isLoadingAddMember, simulateAddMemberError]);

  // Contract write functions
  const createProposal = async () => {
    const _createProposal = async () => {
      if (!simulateCreateProposal?.request) return;
      
      const txHash = await writeContractAsync(simulateCreateProposal.request);
      const receipt = await waitForTransactionReceipt(client, { hash: txHash });
      
      if (receipt) {
        alert('Proposal created successfully!');
        setRecipientInput('');
        setAmountInput('');
        setDescriptionInput('');
        await refetchAllVariables();
        await fetchProposals();
      } else {
        throw new Error('Create proposal failed!');
      }
    };

    try {
      await _createProposal();
    } catch (err) {
      console.error(err);
    }
  };

  const vote = async () => {
    const _vote = async () => {
      if (!simulateVote?.request) return;
      
      const txHash = await writeContractAsync(simulateVote.request);
      const receipt = await waitForTransactionReceipt(client, { hash: txHash });
      
      if (receipt) {
        alert('Vote cast successfully!');
        setProposalIdInput('');
        setCommentInput('');
        await refetchAllVariables();
      } else {
        throw new Error('Vote failed!');
      }
    };

    try {
      await _vote();
    } catch (err) {
      console.error(err);
    }
  };

  const fulfillProposal = async (proposalId: number) => {
    try {
      const txHash = await writeContractAsync({
        ...contracts.dao,
        functionName: 'fulfillProposal',
        args: [BigInt(proposalId)],
      });

      const receipt = await waitForTransactionReceipt(client, { hash: txHash });

      if (receipt) {
        alert('Proposal fulfilled successfully!');
        await refetchAllVariables();
        await fetchProposals();
      } else {
        throw new Error('Fulfill proposal failed!');
      }
    } catch (error) {
      console.error(error);
    }
  };

  const addMember = async () => {
    const _addMember = async () => {
      if (!simulateAddMember?.request) return;
      
      const txHash = await writeContractAsync(simulateAddMember.request);
      const receipt = await waitForTransactionReceipt(client, { hash: txHash });
      
      if (receipt) {
        alert('Member added successfully!');
        setMemberAddressInput('');
        await refetchAllVariables();
      } else {
        throw new Error('Add member failed!');
      }
    };

    try {
      await _addMember();
    } catch (err) {
      console.error(err);
    }
  };

  const fetchProposals = async () => {
  if (!proposalCount) return;
  
  const proposalsData: Proposal[] = [];
  for (let i = 0; i < Number(proposalCount); i++) {
    try {
      proposalsData.push({
        id: i,
        description: `Proposal ${i + 1}`,
        recipient: '0x...',
        amount: BigInt(0),
        deadline: Date.now() + 7 * 24 * 60 * 60 * 1000,
        executed: false
      });
    } catch (error) {
      console.error(`Error fetching proposal ${i}:`, error);
    }
  }
  setProposals(proposalsData);
};

  useEffect(() => {
    fetchProposals();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalCount]);

  if (!connectedAccount) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="bg-white p-8 rounded-lg shadow-md text-center">
          <h2 className="text-2xl font-bold mb-4">DAO Governance</h2>
          <p className="text-gray-600 mb-6">Please connect your wallet to participate</p>
          <div className='flex justify-center'>
          <ConnectButton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-8 py-6 max-w-6xl mx-auto h-full">
      {/* DAO Info Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">DAO Governance</h1>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p>Connected: {connectedAccount?.slice(0, 6)}...{connectedAccount?.slice(-4)}</p>
            <p>Member Status: {isMember ? '✅ Member' : '❌ Not Member'}</p>
            <p>Admin: {admin === connectedAccount ? 'You are admin' : 'Not admin'}</p>
          </div>
          <div>
            <p>Total Proposals: {proposalCount ? Number(proposalCount) : 0}</p>
            <p>DAO Token: {daoToken?.slice(0, 6)}...{daoToken?.slice(-4)}</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex space-x-1 mb-6 bg-gray-100 p-1 rounded-lg">
        {['proposals', 'create', 'vote', 'admin'].map((tab) => (
          <button
            key={tab}
            onClick={() => setSelectedTab(tab)}
            className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              selectedTab === tab
                ? 'bg-white text-blue-600 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Proposals Tab */}
      {selectedTab === 'proposals' && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold mb-4">Active Proposals</h2>
          {proposals.length === 0 ? (
            <div className="bg-white p-8 rounded-lg shadow text-center">
              <p className="text-gray-500">No proposals found</p>
            </div>
          ) : (
            proposals.map((proposal) => (
              <div key={proposal.id} className="bg-white p-6 rounded-lg shadow border-l-4 border-l-blue-500">
                <div className="flex justify-between items-start mb-4">
                  <h3 className="text-lg font-medium">Proposal #{proposal.id}</h3>
                  <span className={`px-2 py-1 rounded text-xs ${
                    proposal.executed 
                      ? 'bg-green-100 text-green-800' 
                      : 'bg-orange-100 text-orange-800'
                  }`}>
                    {proposal.executed ? 'Executed' : 'Active'}
                  </span>
                </div>
                <p className="text-gray-700 mb-4">{proposal.description}</p>
                <div className="grid grid-cols-2 gap-4 text-sm mb-4">
                  <div>
                    <span className="font-medium">Recipient:</span>
                    <p className="font-mono text-xs">{proposal.recipient}</p>
                  </div>
                  <div>
                    <span className="font-medium">Amount:</span>
                    <p>{formatEther(proposal.amount)} ETH</p>
                  </div>
                </div>
                {!proposal.executed && isMember && (
                  <button
                    onClick={() => fulfillProposal(proposal.id)}
                    disabled={isTransactionLoading}
                    className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:bg-gray-400"
                  >
                    {isTransactionLoading ? 'Fulfilling...' : 'Fulfill'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Create Proposal Tab */}
      {selectedTab === 'create' && (
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold mb-4">Create New Proposal</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Recipient Address</label>
              <input
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="0x..."
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Amount (ETH)</label>
              <input
                type="number"
                step="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.0"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Description</label>
              <textarea
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder="Describe your proposal..."
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={createProposal}
                disabled={isTransactionLoading || createProposalError[0]}
                className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400"
              >
                {isLoadingCreateProposal ? 'Loading...' : 'Create Proposal'}
              </button>
              {createProposalError[1] && (
                <p className="text-red-600 text-sm">{createProposalError[1]}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vote Tab */}
      {selectedTab === 'vote' && (
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold mb-4">Cast Your Vote</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Proposal ID</label>
              <input
                type="number"
                value={proposalIdInput}
                onChange={(e) => setProposalIdInput(e.target.value)}
                placeholder="Enter proposal ID"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Your Vote</label>
              <div className="flex space-x-4">
                {[
                  { value: ProposalState.FOR, label: 'For', color: 'bg-green-100 text-green-800' },
                  { value: ProposalState.AGAINST, label: 'Against', color: 'bg-red-100 text-red-800' },
                  { value: ProposalState.ABSTAIN, label: 'Abstain', color: 'bg-gray-100 text-gray-800' }
                ].map((option) => (
                  <label key={option.value} className="flex items-center cursor-pointer">
                    <input
                      type="radio"
                      name="vote"
                      value={option.value}
                      checked={voteState === option.value}
                      onChange={(e) => setVoteState(parseInt(e.target.value) as ProposalStateType)}
                      className="mr-2"
                    />
                    <span className={`px-3 py-1 rounded text-sm ${option.color}`}>
                      {option.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Comment (Optional)</label>
              <textarea
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Add your comment..."
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={vote}
                disabled={isTransactionLoading || voteError[0]}
                className="px-6 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 disabled:bg-gray-400"
              >
                {isLoadingVote ? 'Loading...' : 'Submit Vote'}
              </button>
              {voteError[1] && (
                <p className="text-red-600 text-sm">{voteError[1]}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin Tab */}
      {selectedTab === 'admin' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-lg shadow">
            <h2 className="text-xl font-semibold mb-4">Admin Panel</h2>
            <div className="mb-4">
              <p className="text-sm text-gray-600">Current Admin:</p>
              <p className="font-mono text-sm">{admin}</p>
              <p className="text-xs text-gray-500 mt-1">
                {admin?.toLowerCase() === connectedAccount?.toLowerCase() ? 'You are the admin' : 'You are not the admin'}
              </p>
            </div>
          </div>

          {admin?.toLowerCase() === connectedAccount?.toLowerCase() && (
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-medium mb-4">Add New Member</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Member Address</label>
                  <input
                    type="text"
                    value={memberAddressInput}
                    onChange={(e) => setMemberAddressInput(e.target.value)}
                    placeholder="0x..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="flex items-center gap-4">
                  <button
                    onClick={addMember}
                    disabled={isTransactionLoading || addMemberError[0]}
                    className="px-6 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:bg-gray-400 font-medium"
                  >
                    {isLoadingAddMember ? 'Loading...' : 'Add Member'}
                  </button>
                  {addMemberError[1] && (
                    <p className="text-red-600 text-sm font-medium">{addMemberError[1]}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {admin?.toLowerCase() !== connectedAccount?.toLowerCase() && (
            <div className="bg-white p-8 rounded-lg shadow text-center">
              <p className="text-gray-500">Admin functions are only available to the contract admin</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Main;