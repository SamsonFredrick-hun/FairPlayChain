(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-THRESHOLD u101)
(define-constant ERR-INVALID-MATCH-ID u102)
(define-constant ERR-MATCH-NOT-FOUND u103)
(define-constant ERR-INVALID-DEVIATION u104)
(define-constant ERR-INVALID-HISTORY-LENGTH u105)
(define-constant ERR-ANOMALY-ALREADY_EXISTS u106)
(define-constant ERR-ANOMALY-NOT-FOUND u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-MIN_POOL u110)
(define-constant ERR-INVALID-MAX_SPIKE u111)
(define-constant ERR_UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-MAX_ANOMALIES_EXCEEDED u114)
(define-constant ERR-INVALID-DETECTION_TYPE u115)
(define-constant ERR-INVALID_CONFIDENCE_LEVEL u116)
(define-constant ERR-INVALID_WINDOW_SIZE u117)
(define-constant ERR-INVALID_SOURCE u118)
(define-constant ERR-INVALID_STATUS u119)
(define-constant ERR-INVALID_AVERAGE u120)

(define-data-var next-anomaly-id uint u0)
(define-data-var max-anomalies uint u10000)
(define-data-var detection-fee uint u500)
(define-data-var authority-contract (optional principal) none)

(define-map anomalies
  uint
  {
    match-id: uint,
    pool-amount: uint,
    deviation: uint,
    timestamp: uint,
    detector: principal,
    detection-type: (string-ascii 50),
    confidence-level: uint,
    window-size: uint,
    source: (string-ascii 100),
    status: bool,
    min-pool: uint,
    max-spike: uint,
    historical-average: uint
  }
)

(define-map anomalies-by-match
  uint
  uint)

(define-map anomaly-updates
  uint
  {
    update-deviation: uint,
    update-confidence-level: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-map historical-pools
  uint
  (list 100 uint)
)

(define-map detection-params
  (string-ascii 50)
  {
    threshold: uint,
    min-deviation: uint,
    max-history: uint
  }
)

(define-read-only (get-anomaly (id uint))
  (map-get? anomalies id)
)

(define-read-only (get-anomaly-updates (id uint))
  (map-get? anomaly-updates id)
)

(define-read-only (is-anomaly-registered (match-id uint))
  (is-some (map-get? anomalies-by-match match-id))
)

(define-read-only (get-historical-pools (match-id uint))
  (default-to (list) (map-get? historical-pools match-id))
)

(define-read-only (get-detection-params (type (string-ascii 50)))
  (map-get? detection-params type)
)

(define-private (validate-threshold (threshold uint))
  (if (> threshold u0)
      (ok true)
      (err ERR-INVALID-THRESHOLD))
)

(define-private (validate-deviation (dev uint))
  (if (and (> dev u0) (<= dev u100))
      (ok true)
      (err ERR-INVALID-DEVIATION))
)

(define-private (validate-history-length (len uint))
  (if (and (> len u0) (<= len u100))
      (ok true)
      (err ERR-INVALID-HISTORY-LENGTH))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-detection-type (type (string-ascii 50)))
  (if (or (is-eq type "volume-spike") (is-eq type "odds-deviation") (is-eq type "pattern-mismatch"))
      (ok true)
      (err ERR-INVALID-DETECTION_TYPE))
)

(define-private (validate-confidence-level (level uint))
  (if (<= level u100)
      (ok true)
      (err ERR-INVALID_CONFIDENCE_LEVEL))
)

(define-private (validate-window-size (size uint))
  (if (> size u0)
      (ok true)
      (err ERR-INVALID_WINDOW_SIZE))
)

(define-private (validate-source (src (string-ascii 100)))
  (if (and (> (len src) u0) (<= (len src) u100))
      (ok true)
      (err ERR-INVALID_SOURCE))
)

(define-private (validate-min-pool (min uint))
  (if (> min u0)
      (ok true)
      (err ERR-INVALID_MIN_POOL))
)

(define-private (validate-max-spike (max uint))
  (if (> max u0)
      (ok true)
      (err ERR-INVALID_MAX_SPIKE))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-private (validate-average (avg uint))
  (if (>= avg u0)
      (ok true)
      (err ERR-INVALID_AVERAGE))
)

(define-private (calculate-average (pools (list 100 uint)))
  (fold + pools u0)
)

(define-private (calculate-deviation (current uint) (avg uint))
  (if (> current avg)
      (/ (* (- current avg) u100) avg)
      u0)
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-anomalies (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID_UPDATE_PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-anomalies new-max)
    (ok true)
  )
)

(define-public (set-detection-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID_UPDATE_PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set detection-fee new-fee)
    (ok true)
  )
)

(define-public (set-detection-params
  (type (string-ascii 50))
  (threshold uint)
  (min-deviation uint)
  (max-history uint)
)
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (validate-detection-type type))
    (try! (validate-threshold threshold))
    (try! (validate-deviation min-deviation))
    (try! (validate-history-length max-history))
    (map-set detection-params type
      {
        threshold: threshold,
        min-deviation: min-deviation,
        max-history: max-history
      }
    )
    (ok true)
  )
)

(define-public (detect-anomaly
  (match-id uint)
  (pool-amount uint)
  (detection-type (string-ascii 50))
  (confidence-level uint)
  (window-size uint)
  (source (string-ascii 100))
  (min-pool uint)
  (max-spike uint)
  (historical-average uint)
)
  (let (
        (next-id (var-get next-anomaly-id))
        (current-max (var-get max-anomalies))
        (authority (var-get authority-contract))
        (hist-pools (get-historical-pools match-id))
        (avg-pool (calculate-average hist-pools))
        (deviation (calculate-deviation pool-amount avg-pool))
        (params (unwrap! (get-detection-params detection-type) (err ERR-INVALID_DETECTION_TYPE)))
      )
    (asserts! (< next-id current-max) (err ERR-MAX_ANOMALIES_EXCEEDED))
    (try! (validate-deviation deviation))
    (try! (validate-confidence-level confidence-level))
    (try! (validate-window-size window-size))
    (try! (validate-source source))
    (try! (validate-min-pool min-pool))
    (try! (validate-max-spike max-spike))
    (try! (validate-average historical-average))
    (asserts! (is-none (map-get? anomalies-by-match match-id)) (err ERR_ANOMALY_ALREADY_EXISTS))
    (asserts! (>= pool-amount (get threshold params)) (err ERR-INVALID_THRESHOLD))
    (asserts! (>= deviation (get min-deviation params)) (err ERR_INVALID_DEVIATION))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get detection-fee) tx-sender authority-recipient))
    )
    (map-set anomalies next-id
      {
        match-id: match-id,
        pool-amount: pool-amount,
        deviation: deviation,
        timestamp: block-height,
        detector: tx-sender,
        detection-type: detection-type,
        confidence-level: confidence-level,
        window-size: window-size,
        source: source,
        status: true,
        min-pool: min-pool,
        max-spike: max-spike,
        historical-average: historical-average
      }
    )
    (map-set anomalies-by-match match-id next-id)
    (var-set next-anomaly-id (+ next-id u1))
    (let ((new-hist (unwrap-panic (as-max-len? (cons pool-amount hist-pools) (get max-history params)))))
      (map-set historical-pools match-id new-hist)
    )
    (print { event: "anomaly-detected", id: next-id })
    (contract-call? .AlertSystem trigger-alert match-id "Anomaly detected")
    (ok next-id)
  )
)

(define-public (update-anomaly
  (anomaly-id uint)
  (update-deviation uint)
  (update-confidence-level uint)
)
  (let ((anomaly (map-get? anomalies anomaly-id)))
    (match anomaly
      a
        (begin
          (asserts! (is-eq (get detector a) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-deviation update-deviation))
          (try! (validate-confidence-level update-confidence-level))
          (map-set anomalies anomaly-id
            (merge a
              {
                deviation: update-deviation,
                confidence-level: update-confidence-level,
                timestamp: block-height
              }
            )
          )
          (map-set anomaly-updates anomaly-id
            {
              update-deviation: update-deviation,
              update-confidence-level: update-confidence-level,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "anomaly-updated", id: anomaly-id })
          (ok true)
        )
      (err ERR_ANOMALY-NOT-FOUND)
    )
  )
)

(define-public (get-anomaly-count)
  (ok (var-get next-anomaly-id))
)

(define-public (check-anomaly-existence (match-id uint))
  (ok (is-anomaly-registered match-id))
)

(define-public (add-historical-pool (match-id uint) (amount uint))
  (let (
        (hist (get-historical-pools match-id))
        (params (unwrap! (get-detection-params "volume-spike") (err ERR_INVALID_DETECTION_TYPE)))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (let ((new-hist (unwrap-panic (as-max-len? (cons amount hist) (get max-history params)))))
      (map-set historical-pools match-id new-hist)
      (ok true)
    )
  )
)