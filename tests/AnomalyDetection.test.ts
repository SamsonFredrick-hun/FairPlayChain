import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_THRESHOLD = 101;
const ERR_INVALID_DEVIATION = 104;
const ERR_INVALID_HISTORY_LENGTH = 105;
const ERR_ANOMALY_ALREADY_EXISTS = 106;
const ERR_ANOMALY_NOT_FOUND = 107;
const ERR_INVALID_DETECTION_TYPE = 115;
const ERR_INVALID_CONFIDENCE_LEVEL = 116;
const ERR_INVALID_WINDOW_SIZE = 117;
const ERR_INVALID_SOURCE = 118;
const ERR_INVALID_MIN_POOL = 110;
const ERR_INVALID_MAX_SPIKE = 111;
const ERR_MAX_ANOMALIES_EXCEEDED = 114;
const ERR_INVALID_UPDATE_PARAM = 113;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_INVALID_AVERAGE = 120;

interface Anomaly {
  matchId: number;
  poolAmount: number;
  deviation: number;
  timestamp: number;
  detector: string;
  detectionType: string;
  confidenceLevel: number;
  windowSize: number;
  source: string;
  status: boolean;
  minPool: number;
  maxSpike: number;
  historicalAverage: number;
}

interface AnomalyUpdate {
  updateDeviation: number;
  updateConfidenceLevel: number;
  updateTimestamp: number;
  updater: string;
}

interface DetectionParams {
  threshold: number;
  minDeviation: number;
  maxHistory: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class AnomalyDetectionMock {
  state: {
    nextAnomalyId: number;
    maxAnomalies: number;
    detectionFee: number;
    authorityContract: string | null;
    anomalies: Map<number, Anomaly>;
    anomalyUpdates: Map<number, AnomalyUpdate>;
    anomaliesByMatch: Map<number, number>;
    historicalPools: Map<number, number[]>;
    detectionParams: Map<string, DetectionParams>;
  } = {
    nextAnomalyId: 0,
    maxAnomalies: 10000,
    detectionFee: 500,
    authorityContract: null,
    anomalies: new Map(),
    anomalyUpdates: new Map(),
    anomaliesByMatch: new Map(),
    historicalPools: new Map(),
    detectionParams: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextAnomalyId: 0,
      maxAnomalies: 10000,
      detectionFee: 500,
      authorityContract: null,
      anomalies: new Map(),
      anomalyUpdates: new Map(),
      anomaliesByMatch: new Map(),
      historicalPools: new Map(),
      detectionParams: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setDetectionFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newFee < 0) return { ok: false, value: false };
    this.state.detectionFee = newFee;
    return { ok: true, value: true };
  }

  setDetectionParams(
    type: string,
    threshold: number,
    minDeviation: number,
    maxHistory: number
  ): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (!["volume-spike", "odds-deviation", "pattern-mismatch"].includes(type)) return { ok: false, value: false };
    if (threshold <= 0) return { ok: false, value: false };
    if (minDeviation <= 0 || minDeviation > 100) return { ok: false, value: false };
    if (maxHistory <= 0 || maxHistory > 100) return { ok: false, value: false };
    this.state.detectionParams.set(type, { threshold, minDeviation, maxHistory });
    return { ok: true, value: true };
  }

  detectAnomaly(
    matchId: number,
    poolAmount: number,
    detectionType: string,
    confidenceLevel: number,
    windowSize: number,
    source: string,
    minPool: number,
    maxSpike: number,
    historicalAverage: number
  ): Result<number> {
    if (this.state.nextAnomalyId >= this.state.maxAnomalies) return { ok: false, value: ERR_MAX_ANOMALIES_EXCEEDED };
    if (!this.state.detectionParams.has(detectionType)) return { ok: false, value: ERR_INVALID_DETECTION_TYPE };
    if (confidenceLevel > 100) return { ok: false, value: ERR_INVALID_CONFIDENCE_LEVEL };
    if (windowSize <= 0) return { ok: false, value: ERR_INVALID_WINDOW_SIZE };
    if (!source || source.length > 100) return { ok: false, value: ERR_INVALID_SOURCE };
    if (minPool <= 0) return { ok: false, value: ERR_INVALID_MIN_POOL };
    if (maxSpike <= 0) return { ok: false, value: ERR_INVALID_MAX_SPIKE };
    if (historicalAverage < 0) return { ok: false, value: ERR_INVALID_AVERAGE };
    if (this.state.anomaliesByMatch.has(matchId)) return { ok: false, value: ERR_ANOMALY_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    const histPools = this.state.historicalPools.get(matchId) || [];
    const avgPool = histPools.reduce((a, b) => a + b, 0);
    const deviation = poolAmount > avgPool ? Math.floor(((poolAmount - avgPool) * 100) / avgPool) : 0;
    const params = this.state.detectionParams.get(detectionType)!;
    if (deviation <= 0 || deviation < params.minDeviation) return { ok: false, value: ERR_INVALID_DEVIATION };
    if (poolAmount < params.threshold) return { ok: false, value: ERR_INVALID_THRESHOLD };

    this.stxTransfers.push({ amount: this.state.detectionFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextAnomalyId;
    const anomaly: Anomaly = {
      matchId,
      poolAmount,
      deviation,
      timestamp: this.blockHeight,
      detector: this.caller,
      detectionType,
      confidenceLevel,
      windowSize,
      source,
      status: true,
      minPool,
      maxSpike,
      historicalAverage,
    };
    this.state.anomalies.set(id, anomaly);
    this.state.anomaliesByMatch.set(matchId, id);
    this.state.nextAnomalyId++;

    const newHist = [poolAmount, ...histPools].slice(0, params.maxHistory);
    this.state.historicalPools.set(matchId, newHist);

    return { ok: true, value: id };
  }

  getAnomaly(id: number): Anomaly | null {
    return this.state.anomalies.get(id) || null;
  }

  updateAnomaly(id: number, updateDeviation: number, updateConfidenceLevel: number): Result<boolean> {
    const anomaly = this.state.anomalies.get(id);
    if (!anomaly) return { ok: false, value: false };
    if (anomaly.detector !== this.caller) return { ok: false, value: false };
    if (updateDeviation <= 0 || updateDeviation > 100) return { ok: false, value: false };
    if (updateConfidenceLevel > 100) return { ok: false, value: false };

    const updated: Anomaly = {
      ...anomaly,
      deviation: updateDeviation,
      confidenceLevel: updateConfidenceLevel,
      timestamp: this.blockHeight,
    };
    this.state.anomalies.set(id, updated);
    this.state.anomalyUpdates.set(id, {
      updateDeviation,
      updateConfidenceLevel,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getAnomalyCount(): Result<number> {
    return { ok: true, value: this.state.nextAnomalyId };
  }

  checkAnomalyExistence(matchId: number): Result<boolean> {
    return { ok: true, value: this.state.anomaliesByMatch.has(matchId) };
  }

  addHistoricalPool(matchId: number, amount: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (!this.state.detectionParams.has("volume-spike")) return { ok: false, value: false };
    const params = this.state.detectionParams.get("volume-spike")!;
    const hist = this.state.historicalPools.get(matchId) || [];
    const newHist = [amount, ...hist].slice(0, params.maxHistory);
    this.state.historicalPools.set(matchId, newHist);
    return { ok: true, value: true };
  }
}

describe("AnomalyDetection", () => {
  let contract: AnomalyDetectionMock;

  beforeEach(() => {
    contract = new AnomalyDetectionMock();
    contract.reset();
  });

  it("detects anomaly successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.addHistoricalPool(1, 500);
    contract.addHistoricalPool(1, 600);
    const result = contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const anomaly = contract.getAnomaly(0);
    expect(anomaly?.matchId).toBe(1);
    expect(anomaly?.poolAmount).toBe(2000);
    expect(anomaly?.detectionType).toBe("volume-spike");
    expect(anomaly?.confidenceLevel).toBe(80);
    expect(anomaly?.windowSize).toBe(10);
    expect(anomaly?.source).toBe("OracleSource");
    expect(anomaly?.minPool).toBe(500);
    expect(anomaly?.maxSpike).toBe(3000);
    expect(anomaly?.historicalAverage).toBe(550);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate anomalies for match", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    const result = contract.detectAnomaly(
      1,
      2500,
      "volume-spike",
      90,
      15,
      "NewSource",
      600,
      3500,
      600
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ANOMALY_ALREADY_EXISTS);
  });

  it("rejects non-authorized caller for params", () => {
    const result = contract.setDetectionParams("volume-spike", 1000, 10, 5);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects invalid deviation", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.addHistoricalPool(1, 500);
    contract.addHistoricalPool(1, 600);
    const result = contract.detectAnomaly(
      1,
      550,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DEVIATION);
  });

  it("updates anomaly successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    const result = contract.updateAnomaly(0, 30, 90);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const anomaly = contract.getAnomaly(0);
    expect(anomaly?.deviation).toBe(30);
    expect(anomaly?.confidenceLevel).toBe(90);
    const update = contract.state.anomalyUpdates.get(0);
    expect(update?.updateDeviation).toBe(30);
    expect(update?.updateConfidenceLevel).toBe(90);
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update for non-existent anomaly", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateAnomaly(99, 30, 90);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects update by non-detector", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateAnomaly(0, 30, 90);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets detection fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setDetectionFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.detectionFee).toBe(1000);
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects detection fee change without authority", () => {
    const result = contract.setDetectionFee(1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("returns correct anomaly count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    contract.detectAnomaly(
      2,
      2500,
      "volume-spike",
      90,
      15,
      "NewSource",
      600,
      3500,
      600
    );
    const result = contract.getAnomalyCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks anomaly existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    const result = contract.checkAnomalyExistence(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkAnomalyExistence(99);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses anomaly params with Clarity types", () => {
    const type = stringAsciiCV("volume-spike");
    const threshold = uintCV(1000);
    const minDeviation = uintCV(10);
    expect(type.value).toBe("volume-spike");
    expect(threshold.value).toEqual(BigInt(1000));
    expect(minDeviation.value).toEqual(BigInt(10));
  });

  it("rejects detection with invalid type", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.detectAnomaly(
      1,
      2000,
      "invalid-type",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DETECTION_TYPE);
  });

  it("rejects detection with max anomalies exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    contract.state.maxAnomalies = 1;
    contract.detectAnomaly(
      1,
      2000,
      "volume-spike",
      80,
      10,
      "OracleSource",
      500,
      3000,
      550
    );
    const result = contract.detectAnomaly(
      2,
      2500,
      "volume-spike",
      90,
      15,
      "NewSource",
      600,
      3500,
      600
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_ANOMALIES_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("adds historical pool successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 5);
    const result = contract.addHistoricalPool(1, 500);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const hist = contract.state.historicalPools.get(1);
    expect(hist).toEqual([500]);
  });

  it("limits historical pools to max history", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDetectionParams("volume-spike", 1000, 10, 3);
    contract.addHistoricalPool(1, 500);
    contract.addHistoricalPool(1, 600);
    contract.addHistoricalPool(1, 700);
    contract.addHistoricalPool(1, 800);
    const hist = contract.state.historicalPools.get(1);
    expect(hist).toEqual([800, 700, 600]);
  });
});