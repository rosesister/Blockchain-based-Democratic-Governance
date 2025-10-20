import { describe, it, expect, beforeEach } from "vitest";
import { ClarityValue, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_ELECTION_ID = 101;
const ERR_INVALID_CANDIDATE_ID = 102;
const ERR_INVALID_VOTER = 103;
const ERR_ALREADY_VOTED = 104;
const ERR_ELECTION_NOT_STARTED = 105;
const ERR_ELECTION_ENDED = 106;
const ERR_INVALID_RECALL_ID = 107;
const ERR_INVALID_PROPOSAL_ID = 108;
const ERR_INVALID_VOTE_WEIGHT = 109;
const ERR_INVALID_STATUS = 110;
const ERR_INVALID_PARAMS = 111;
const ERR_NOT_ELIGIBLE = 112;
const ERR_TALLY_FAILED = 113;
const ERR_INVALID_THRESHOLD = 114;
const ERR_INVALID_DURATION = 115;
const ERR_INVALID_SECRET = 116;
const ERR_INVALID_HASH = 117;
const ERR_INTEGRATION_FAILED = 118;
const ERR_INVALID_TYPE = 119;
const ERR_MAX_ELECTIONS_EXCEEDED = 120;
const ERR_INVALID_START_TIME = 121;
const ERR_INVALID_END_TIME = 122;
const ERR_INVALID_VOTER_HASH = 123;
const ERR_INVALID_PROPOSAL_TYPE = 124;
const ERR_INVALID_RECALL_THRESHOLD = 125;
const ERR_INVALID_VOTING_POWER = 126;
const ERR_INVALID_GRACE_PERIOD = 127;
const ERR_INVALID_QUORUM = 128;
const ERR_QUORUM_NOT_MET = 129;
const ERR_INVALID_AUDIT = 130;

interface Election {
  startTime: number;
  endTime: number;
  status: boolean;
  candidateCount: number;
  voterCount: number;
  totalVotes: number;
  quorum: number;
  electionType: string;
  description: string;
}

interface Candidate {
  name: string;
  votes: number;
  manifestoHash: Buffer;
}

interface Vote {
  candidateId: number;
  voteHash: Buffer;
  timestamp: number;
}

interface Recall {
  target: string;
  startTime: number;
  endTime: number;
  yesVotes: number;
  noVotes: number;
  threshold: number;
  status: boolean;
}

interface Proposal {
  proposer: string;
  description: string;
  yesVotes: number;
  noVotes: number;
  voteWeightTotal: number;
  endTime: number;
  status: boolean;
}

interface VoterEligibility {
  registered: boolean;
  votingPower: number;
  lastVote: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class VotingMock {
  state: {
    nextElectionId: number;
    maxElections: number;
    votingFee: number;
    adminPrincipal: string;
    elections: Map<number, Election>;
    candidates: Map<string, Candidate>;
    votes: Map<string, Vote>;
    recalls: Map<number, Recall>;
    proposals: Map<number, Proposal>;
    voterEligibility: Map<string, VoterEligibility>;
  } = {
    nextElectionId: 0,
    maxElections: 1000,
    votingFee: 100,
    adminPrincipal: "ST1TEST",
    elections: new Map(),
    candidates: new Map(),
    votes: new Map(),
    recalls: new Map(),
    proposals: new Map(),
    voterEligibility: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextElectionId: 0,
      maxElections: 1000,
      votingFee: 100,
      adminPrincipal: "ST1TEST",
      elections: new Map(),
      candidates: new Map(),
      votes: new Map(),
      recalls: new Map(),
      proposals: new Map(),
      voterEligibility: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  private getCandidateKey(electionId: number, candidateId: number): string {
    return `${electionId}-${candidateId}`;
  }

  private getVoteKey(electionId: number, voter: string): string {
    return `${electionId}-${voter}`;
  }

  registerVoter(votingPower: number): Result<boolean> {
    if (votingPower <= 0) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    this.state.voterEligibility.set(this.caller, {
      registered: true,
      votingPower: votingPower,
      lastVote: 0,
    });
    return { ok: true, value: true };
  }

  createElection(startTime: number, endTime: number, quorum: number, electionType: string, description: string): Result<number> {
    if (this.state.nextElectionId >= this.state.maxElections) return { ok: false, value: ERR_MAX_ELECTIONS_EXCEEDED };
    if (startTime <= this.blockHeight) return { ok: false, value: ERR_INVALID_START_TIME };
    if (endTime <= startTime) return { ok: false, value: ERR_INVALID_END_TIME };
    const id = this.state.nextElectionId;
    this.state.elections.set(id, {
      startTime,
      endTime,
      status: true,
      candidateCount: 0,
      voterCount: 0,
      totalVotes: 0,
      quorum,
      electionType,
      description,
    });
    this.state.nextElectionId++;
    return { ok: true, value: id };
  }

  addCandidate(electionId: number, name: string, manifestoHash: Buffer): Result<boolean> {
    const election = this.state.elections.get(electionId);
    if (!election) return { ok: false, value: ERR_INVALID_ELECTION_ID };
    const count = election.candidateCount;
    const key = this.getCandidateKey(electionId, count);
    this.state.candidates.set(key, {
      name,
      votes: 0,
      manifestoHash,
    });
    election.candidateCount++;
    return { ok: true, value: true };
  }

  castElectionVote(electionId: number, candidateId: number, voterSecret: number): Result<Buffer> {
    if (!this.state.elections.has(electionId)) return { ok: false, value: Buffer.from([]) };
    const candidateKey = this.getCandidateKey(electionId, candidateId);
    if (!this.state.candidates.has(candidateKey)) return { ok: false, value: Buffer.from([]) };
    const eligibility = this.state.voterEligibility.get(this.caller);
    if (!eligibility || !eligibility.registered) return { ok: false, value: Buffer.from([]) };
    const voteKey = this.getVoteKey(electionId, this.caller);
    if (this.state.votes.has(voteKey)) return { ok: false, value: Buffer.from([]) };
    const election = this.state.elections.get(electionId)!;
    if (this.blockHeight < election.startTime) return { ok: false, value: Buffer.from([]) };
    if (this.blockHeight > election.endTime) return { ok: false, value: Buffer.from([]) };
    const voteHash = Buffer.from(voterSecret.toString() + this.blockHeight.toString());
    this.state.votes.set(voteKey, {
      candidateId,
      voteHash,
      timestamp: this.blockHeight,
    });
    election.totalVotes++;
    election.voterCount++;
    return { ok: true, value: voteHash };
  }

  tallyElectionResults(electionId: number): Result<number> {
    const election = this.state.elections.get(electionId);
    if (!election) return { ok: false, value: ERR_INVALID_ELECTION_ID };
    if (this.blockHeight <= election.endTime) return { ok: false, value: ERR_ELECTION_ENDED };
    if (election.totalVotes < election.quorum) return { ok: false, value: ERR_QUORUM_NOT_MET };
    return { ok: true, value: election.totalVotes };
  }

  createRecall(target: string, endTime: number, threshold: number): Result<number> {
    const id = this.state.nextElectionId;
    this.state.nextElectionId++;
    this.state.recalls.set(id, {
      target,
      startTime: this.blockHeight,
      endTime,
      yesVotes: 0,
      noVotes: 0,
      threshold,
      status: true,
    });
    return { ok: true, value: id };
  }

  castRecallVote(recallId: number, support: boolean): Result<boolean> {
    const recall = this.state.recalls.get(recallId);
    if (!recall) return { ok: false, value: ERR_INVALID_RECALL_ID };
    const eligibility = this.state.voterEligibility.get(this.caller);
    if (!eligibility || !eligibility.registered) return { ok: false, value: ERR_NOT_ELIGIBLE };
    if (this.blockHeight < recall.startTime || this.blockHeight > recall.endTime) return { ok: false, value: ERR_ELECTION_ENDED };
    if (support) {
      recall.yesVotes++;
    } else {
      recall.noVotes++;
    }
    return { ok: true, value: true };
  }

  executeRecallResults(recallId: number): Result<boolean> {
    const recall = this.state.recalls.get(recallId);
    if (!recall) return { ok: false, value: ERR_INVALID_RECALL_ID };
    if (this.blockHeight <= recall.endTime) return { ok: false, value: ERR_ELECTION_ENDED };
    const success = recall.yesVotes >= recall.threshold;
    return { ok: true, value: success };
  }

  createProposal(description: string, endTime: number): Result<number> {
    const id = this.state.nextElectionId;
    this.state.nextElectionId++;
    this.state.proposals.set(id, {
      proposer: this.caller,
      description,
      yesVotes: 0,
      noVotes: 0,
      voteWeightTotal: 0,
      endTime,
      status: true,
    });
    return { ok: true, value: id };
  }

  castProposalVote(proposalId: number, support: boolean, voteWeight: number): Result<boolean> {
    const proposal = this.state.proposals.get(proposalId);
    if (!proposal) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    if (voteWeight <= 0) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    const eligibility = this.state.voterEligibility.get(this.caller);
    if (!eligibility || !eligibility.registered) return { ok: false, value: ERR_NOT_ELIGIBLE };
    if (this.blockHeight > proposal.endTime) return { ok: false, value: ERR_ELECTION_ENDED };
    if (support) {
      proposal.yesVotes += voteWeight;
    } else {
      proposal.noVotes += voteWeight;
    }
    proposal.voteWeightTotal += voteWeight;
    return { ok: true, value: true };
  }

  tallyProposalResults(proposalId: number): Result<boolean> {
    const proposal = this.state.proposals.get(proposalId);
    if (!proposal) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    if (this.blockHeight <= proposal.endTime) return { ok: false, value: ERR_ELECTION_ENDED };
    const passed = proposal.yesVotes > proposal.noVotes;
    return { ok: true, value: passed };
  }

  setAdmin(newAdmin: string): Result<boolean> {
    if (this.caller !== this.state.adminPrincipal) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.adminPrincipal = newAdmin;
    return { ok: true, value: true };
  }
}

describe("VotingContract", () => {
  let contract: VotingMock;

  beforeEach(() => {
    contract = new VotingMock();
    contract.reset();
  });

  it("registers a voter successfully", () => {
    const result = contract.registerVoter(10);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const eligibility = contract.state.voterEligibility.get("ST1TEST");
    expect(eligibility?.registered).toBe(true);
    expect(eligibility?.votingPower).toBe(10);
  });

  it("rejects invalid voting power", () => {
    const result = contract.registerVoter(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VOTE_WEIGHT);
  });

  it("creates an election successfully", () => {
    contract.blockHeight = 100;
    const result = contract.createElection(101, 200, 50, "general", "Test election");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const election = contract.state.elections.get(0);
    expect(election?.startTime).toBe(101);
    expect(election?.endTime).toBe(200);
    expect(election?.quorum).toBe(50);
  });

  it("rejects election with invalid start time", () => {
    contract.blockHeight = 100;
    const result = contract.createElection(99, 200, 50, "general", "Test");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_START_TIME);
  });

  it("adds a candidate successfully", () => {
    contract.createElection(101, 200, 50, "general", "Test");
    const manifestoHash = Buffer.from("hash");
    const result = contract.addCandidate(0, "Candidate1", manifestoHash);
    expect(result.ok).toBe(true);
    const key = "0-0";
    const candidate = contract.state.candidates.get(key);
    expect(candidate?.name).toBe("Candidate1");
  });

  it("rejects vote before election start", () => {
    contract.blockHeight = 100;
    contract.createElection(101, 200, 50, "general", "Test");
    contract.addCandidate(0, "Candidate1", Buffer.from("hash"));
    contract.registerVoter(10);
    const result = contract.castElectionVote(0, 0, 12345);
    expect(result.ok).toBe(false);
  });

  it("rejects tally before end", () => {
    contract.createElection(101, 200, 50, "general", "Test");
    const result = contract.tallyElectionResults(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ELECTION_ENDED);
  });

  it("creates recall successfully", () => {
    const result = contract.createRecall("ST2TARGET", 200, 50);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const recall = contract.state.recalls.get(0);
    expect(recall?.target).toBe("ST2TARGET");
    expect(recall?.threshold).toBe(50);
  });

  it("casts recall vote successfully", () => {
    contract.createRecall("ST2TARGET", 200, 50);
    contract.registerVoter(10);
    contract.blockHeight = 100;
    const result = contract.castRecallVote(0, true);
    expect(result.ok).toBe(true);
    const recall = contract.state.recalls.get(0);
    expect(recall?.yesVotes).toBe(1);
  });

  it("executes recall results successfully", () => {
    contract.createRecall("ST2TARGET", 200, 1);
    contract.registerVoter(10);
    contract.castRecallVote(0, true);
    contract.blockHeight = 201;
    const result = contract.executeRecallResults(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("creates proposal successfully", () => {
    const result = contract.createProposal("Test proposal", 200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const proposal = contract.state.proposals.get(0);
    expect(proposal?.description).toBe("Test proposal");
  });

  it("casts proposal vote successfully", () => {
    contract.createProposal("Test", 200);
    contract.registerVoter(10);
    contract.blockHeight = 100;
    const result = contract.castProposalVote(0, true, 5);
    expect(result.ok).toBe(true);
    const proposal = contract.state.proposals.get(0);
    expect(proposal?.yesVotes).toBe(5);
    expect(proposal?.voteWeightTotal).toBe(5);
  });

  it("tallies proposal results successfully", () => {
    contract.createProposal("Test", 200);
    contract.registerVoter(10);
    contract.blockHeight = 100;
    contract.castProposalVote(0, true, 5);
    contract.blockHeight = 201;
    const result = contract.tallyProposalResults(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("sets admin successfully", () => {
    const result = contract.setAdmin("ST2NEWADMIN");
    expect(result.ok).toBe(true);
    expect(contract.state.adminPrincipal).toBe("ST2NEWADMIN");
  });

  it("rejects set admin by non-admin", () => {
    contract.caller = "ST3FAKE";
    const result = contract.setAdmin("ST2NEWADMIN");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("uses Clarity types for parameters", () => {
    const power = uintCV(10);
    expect(power.value).toEqual(BigInt(10));
  });
});