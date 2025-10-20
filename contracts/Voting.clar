(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-ELECTION-ID u101)
(define-constant ERR-INVALID-CANDIDATE-ID u102)
(define-constant ERR-INVALID-VOTER u103)
(define-constant ERR-ALREADY-VOTED u104)
(define-constant ERR-ELECTION-NOT-STARTED u105)
(define-constant ERR-ELECTION-ENDED u106)
(define-constant ERR-INVALID-RECALL-ID u107)
(define-constant ERR-INVALID-PROPOSAL-ID u108)
(define-constant ERR-INVALID-VOTE-WEIGHT u109)
(define-constant ERR-INVALID-STATUS u110)
(define-constant ERR-INVALID-PARAMS u111)
(define-constant ERR-NOT-ELIGIBLE u112)
(define-constant ERR-TALLY-FAILED u113)
(define-constant ERR-INVALID-THRESHOLD u114)
(define-constant ERR-INVALID-DURATION u115)
(define-constant ERR-INVALID-SECRET u116)
(define-constant ERR-INVALID-HASH u117)
(define-constant ERR-INTEGRATION-FAILED u118)
(define-constant ERR-INVALID-TYPE u119)
(define-constant ERR-MAX-ELECTIONS-EXCEEDED u120)
(define-constant ERR-INVALID-START-TIME u121)
(define-constant ERR-INVALID-END-TIME u122)
(define-constant ERR-INVALID-VOTER-HASH u123)
(define-constant ERR-INVALID-PROPOSAL-TYPE u124)
(define-constant ERR-INVALID-RECALL-THRESHOLD u125)
(define-constant ERR-INVALID-VOTING-POWER u126)
(define-constant ERR-INVALID-GRACE-PERIOD u127)
(define-constant ERR-INVALID-QUORUM u128)
(define-constant ERR-QUORUM-NOT-MET u129)
(define-constant ERR-INVALID-AUDIT u130)

(define-data-var next-election-id uint u0)
(define-data-var max-elections uint u1000)
(define-data-var voting-fee uint u100)
(define-data-var admin-principal principal tx-sender)

(define-map elections
  uint
  {
    start-time: uint,
    end-time: uint,
    status: bool,
    candidate-count: uint,
    voter-count: uint,
    total-votes: uint,
    quorum: uint,
    election-type: (string-utf8 50),
    description: (string-utf8 200)
  }
)

(define-map candidates
  { election-id: uint, candidate-id: uint }
  {
    name: (string-utf8 100),
    votes: uint,
    manifesto-hash: (buff 32)
  }
)

(define-map votes
  { election-id: uint, voter: principal }
  {
    candidate-id: uint,
    vote-hash: (buff 32),
    timestamp: uint
  }
)

(define-map recalls
  uint
  {
    target: principal,
    start-time: uint,
    end-time: uint,
    yes-votes: uint,
    no-votes: uint,
    threshold: uint,
    status: bool
  }
)

(define-map proposals
  uint
  {
    proposer: principal,
    description: (string-utf8 200),
    yes-votes: uint,
    no-votes: uint,
    vote-weight-total: uint,
    end-time: uint,
    status: bool
  }
)

(define-map voter-eligibility
  principal
  {
    registered: bool,
    voting-power: uint,
    last-vote: uint
  }
)

(define-read-only (get-election (id uint))
  (map-get? elections id)
)

(define-read-only (get-candidate (election-id uint) (candidate-id uint))
  (map-get? candidates { election-id: election-id, candidate-id: candidate-id })
)

(define-read-only (get-vote (election-id uint) (voter principal))
  (map-get? votes { election-id: election-id, voter: voter })
)

(define-read-only (get-recall (id uint))
  (map-get? recalls id)
)

(define-read-only (get-proposal (id uint))
  (map-get? proposals id)
)

(define-read-only (get-voter-eligibility (voter principal))
  (map-get? voter-eligibility voter)
)

(define-private (validate-election-id (id uint))
  (if (< id (var-get next-election-id))
      (ok true)
      (err ERR-INVALID-ELECTION-ID))
)

(define-private (validate-candidate-id (election-id uint) (candidate-id uint))
  (match (get-candidate election-id candidate-id)
    some (ok true)
    none (err ERR-INVALID-CANDIDATE-ID))
)

(define-private (validate-voter (voter principal))
  (match (get-voter-eligibility voter)
    eligibility (if (get registered eligibility)
                    (ok true)
                    (err ERR-NOT-ELIGIBLE))
    none (err ERR-INVALID-VOTER))
)

(define-private (validate-not-voted (election-id uint) (voter principal))
  (match (get-vote election-id voter)
    some (err ERR-ALREADY-VOTED)
    none (ok true))
)

(define-private (validate-election-active (election-id uint))
  (match (get-election election-id)
    election (let ((now block-height))
               (if (and (>= now (get start-time election)) (<= now (get end-time election)))
                   (ok true)
                   (if (< now (get start-time election))
                       (err ERR-ELECTION-NOT-STARTED)
                       (err ERR-ELECTION-ENDED))))
    none (err ERR-INVALID-ELECTION-ID))
)

(define-private (validate-recall-id (id uint))
  (match (get-recall id)
    some (ok true)
    none (err ERR-INVALID-RECALL-ID))
)

(define-private (validate-proposal-id (id uint))
  (match (get-proposal id)
    some (ok true)
    none (err ERR-INVALID-PROPOSAL-ID))
)

(define-private (validate-vote-weight (weight uint))
  (if (> weight u0)
      (ok true)
      (err ERR-INVALID-VOTE-WEIGHT))
)

(define-private (validate-quorum (election-id uint) (total-votes uint))
  (match (get-election election-id)
    election (if (>= total-votes (get quorum election))
                 (ok true)
                 (err ERR-QUORUM-NOT-MET))
    none (err ERR-INVALID-ELECTION-ID))
)

(define-public (register-voter (voting-power uint))
  (begin
    (try! (validate-vote-weight voting-power))
    (map-set voter-eligibility tx-sender
      {
        registered: true,
        voting-power: voting-power,
        last-vote: u0
      }
    )
    (ok true)
  )
)

(define-public (create-election (start-time uint) (end-time uint) (quorum uint) (election-type (string-utf8 50)) (description (string-utf8 200)))
  (let ((next-id (var-get next-election-id)))
    (asserts! (< next-id (var-get max-elections)) (err ERR-MAX-ELECTIONS-EXCEEDED))
    (asserts! (> start-time block-height) (err ERR-INVALID-START-TIME))
    (asserts! (> end-time start-time) (err ERR-INVALID-END-TIME))
    (map-set elections next-id
      {
        start-time: start-time,
        end-time: end-time,
        status: true,
        candidate-count: u0,
        voter-count: u0,
        total-votes: u0,
        quorum: quorum,
        election-type: election-type,
        description: description
      }
    )
    (var-set next-election-id (+ next-id u1))
    (ok next-id)
  )
)

(define-public (add-candidate (election-id uint) (name (string-utf8 100)) (manifesto-hash (buff 32)))
  (match (get-election election-id)
    election (let ((count (get candidate-count election)))
               (map-set candidates { election-id: election-id, candidate-id: count }
                 {
                   name: name,
                   votes: u0,
                   manifesto-hash: manifesto-hash
                 }
               )
               (map-set elections election-id (merge election { candidate-count: (+ count u1) }))
               (ok true))
    none (err ERR-INVALID-ELECTION-ID))
)

(define-public (cast-election-vote (election-id uint) (candidate-id uint) (voter-secret uint))
  (let ((vote-hash (hash160 (fold + (list voter-secret block-height) u0))))
    (try! (validate-election-id election-id))
    (try! (validate-candidate-id election-id candidate-id))
    (try! (validate-voter tx-sender))
    (try! (validate-not-voted election-id tx-sender))
    (try! (validate-election-active election-id))
    (map-set votes { election-id: election-id, voter: tx-sender }
      {
        candidate-id: candidate-id,
        vote-hash: vote-hash,
        timestamp: block-height
      }
    )
    (match (get-election election-id)
      election (map-set elections election-id (merge election { total-votes: (+ (get total-votes election) u1), voter-count: (+ (get voter-count election) u1) }))
      none (err ERR-INVALID-ELECTION-ID))
    (ok vote-hash)
  )
)

(define-public (tally-election-results (election-id uint))
  (match (get-election election-id)
    election (begin
               (asserts! (> block-height (get end-time election)) (err ERR-ELECTION-ENDED))
               (try! (validate-quorum election-id (get total-votes election)))
               (ok (get total-votes election)))
    none (err ERR-INVALID-ELECTION-ID))
)

(define-public (create-recall (target principal) (end-time uint) (threshold uint))
  (let ((recall-id (var-get next-election-id)))
    (var-set next-election-id (+ recall-id u1))
    (map-set recalls recall-id
      {
        target: target,
        start-time: block-height,
        end-time: end-time,
        yes-votes: u0,
        no-votes: u0,
        threshold: threshold,
        status: true
      }
    )
    (ok recall-id)
  )
)

(define-public (cast-recall-vote (recall-id uint) (support bool))
  (try! (validate-recall-id recall-id))
  (try! (validate-voter tx-sender))
  (match (get-recall recall-id)
    recall (begin
             (asserts! (and (>= block-height (get start-time recall)) (<= block-height (get end-time recall))) (err ERR-ELECTION-ENDED))
             (if support
                 (map-set recalls recall-id (merge recall { yes-votes: (+ (get yes-votes recall) u1) }))
                 (map-set recalls recall-id (merge recall { no-votes: (+ (get no-votes recall) u1) })))
             (ok true))
    none (err ERR-INVALID_RECALL_ID))
)

(define-public (execute-recall-results (recall-id uint))
  (match (get-recall recall-id)
    recall (begin
             (asserts! (> block-height (get end-time recall)) (err ERR-ELECTION-ENDED))
             (if (>= (get yes-votes recall) (get threshold recall))
                 (ok true)
                 (err ERR_THRESHOLD_NOT_MET)))
    none (err ERR-INVALID_RECALL_ID))
)

(define-public (create-proposal (description (string-utf8 200)) (end-time uint))
  (let ((proposal-id (var-get next-election-id)))
    (var-set next-election-id (+ proposal-id u1))
    (map-set proposals proposal-id
      {
        proposer: tx-sender,
        description: description,
        yes-votes: u0,
        no-votes: u0,
        vote-weight-total: u0,
        end-time: end-time,
        status: true
      }
    )
    (ok proposal-id)
  )
)

(define-public (cast-proposal-vote (proposal-id uint) (support bool) (vote-weight uint))
  (try! (validate-proposal-id proposal-id))
  (try! (validate-vote-weight vote-weight))
  (try! (validate-voter tx-sender))
  (match (get-proposal proposal-id)
    proposal (begin
               (asserts! (<= block-height (get end-time proposal)) (err ERR_ELECTION_ENDED))
               (if support
                   (map-set proposals proposal-id (merge proposal { yes-votes: (+ (get yes-votes proposal) vote-weight), vote-weight-total: (+ (get vote-weight-total proposal) vote-weight) }))
                   (map-set proposals proposal-id (merge proposal { no-votes: (+ (get no-votes proposal) vote-weight), vote-weight-total: (+ (get vote-weight-total proposal) vote-weight) })))
               (ok true))
    none (err ERR_INVALID_PROPOSAL_ID))
)

(define-public (tally-proposal-results (proposal-id uint))
  (match (get-proposal proposal-id)
    proposal (begin
               (asserts! (> block-height (get end-time proposal)) (err ERR_ELECTION_ENDED))
               (ok (if (> (get yes-votes proposal) (get no-votes proposal))
                       true
                       false)))
    none (err ERR_INVALID_PROPOSAL_ID))
)

(define-public (set-admin (new-admin principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin-principal)) (err ERR_NOT_AUTHORIZED))
    (var-set admin-principal new-admin)
    (ok true)
  )
)