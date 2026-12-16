import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";

export type DownloadStage =
  | "preparing"
  | "parsing"
  | "downloading"
  | "building_pdf"
  | "done"
  | "cancelled"
  | "error";

export interface DownloadProgressSnapshot {
  jobId: string;
  stage: DownloadStage;
  progress: number;
  current: number;
  total: number;
  message: string;
  filename: string | null;
  savedPath: string | null;
  error: string | null;
}

interface DownloadJobRecord {
  snapshot: DownloadProgressSnapshot;
  emitter: EventEmitter;
  abortController: AbortController;
  pdfBuffer: Buffer | null;
  fallbackFilename: string | null;
}

const JOB_TTL_MS = 10 * 60 * 1000;
const jobs = new Map<string, DownloadJobRecord>();

const scheduleCleanup = (jobId: string): void => {
  const timer = setTimeout(() => {
    const job = jobs.get(jobId);
    if (job) {
      job.emitter.removeAllListeners();
      job.pdfBuffer = null;
      jobs.delete(jobId);
    }
  }, JOB_TTL_MS);
  timer.unref();
};

export const createDownloadJob = (): string => {
  const jobId = randomUUID();
  const emitter = new EventEmitter();
  emitter.setMaxListeners(20);

  jobs.set(jobId, {
    snapshot: {
      jobId,
      stage: "preparing",
      progress: 0,
      current: 0,
      total: 0,
      message: "Підготовка до завантаження...",
      filename: null,
      savedPath: null,
      error: null,
    },
    emitter,
    abortController: new AbortController(),
    pdfBuffer: null,
    fallbackFilename: null,
  });

  return jobId;
};

export const getDownloadJobAbortSignal = (jobId: string): AbortSignal | null => {
  return jobs.get(jobId)?.abortController.signal ?? null;
};

export const updateDownloadJob = (
  jobId: string,
  patch: Partial<Omit<DownloadProgressSnapshot, "jobId">>,
): void => {
  const job = jobs.get(jobId);
  if (!job || job.abortController.signal.aborted) {
    return;
  }

  job.snapshot = {
    ...job.snapshot,
    ...patch,
  };
  job.emitter.emit("progress", job.snapshot);
};

export const completeDownloadJob = (
  jobId: string,
  result: { filename: string; fallbackFilename: string; savedPath: string; pdfBuffer: Buffer },
): void => {
  const job = jobs.get(jobId);
  if (!job || job.abortController.signal.aborted) {
    return;
  }

  job.pdfBuffer = result.pdfBuffer;
  job.fallbackFilename = result.fallbackFilename;
  job.snapshot = {
    ...job.snapshot,
    stage: "done",
    progress: 100,
    message: `PDF збережено: ${result.savedPath}`,
    filename: result.filename,
    savedPath: result.savedPath,
    error: null,
  };
  job.emitter.emit("progress", job.snapshot);
  scheduleCleanup(jobId);
};

export const cancelDownloadJob = (jobId: string): DownloadProgressSnapshot | null => {
  const job = jobs.get(jobId);
  if (!job) {
    return null;
  }

  if (
    job.snapshot.stage === "done" ||
    job.snapshot.stage === "cancelled" ||
    job.snapshot.stage === "error"
  ) {
    return job.snapshot;
  }

  job.abortController.abort(new Error("Завантаження скасовано користувачем"));
  job.pdfBuffer = null;
  job.snapshot = {
    ...job.snapshot,
    stage: "cancelled",
    message: "Завантаження скасовано",
    error: null,
  };
  job.emitter.emit("progress", job.snapshot);
  scheduleCleanup(jobId);

  return job.snapshot;
};

export const failDownloadJob = (jobId: string, errorMessage: string): void => {
  const job = jobs.get(jobId);
  if (!job || job.abortController.signal.aborted) {
    return;
  }

  job.snapshot = {
    ...job.snapshot,
    stage: "error",
    message: errorMessage,
    error: errorMessage,
  };
  job.emitter.emit("progress", job.snapshot);
  scheduleCleanup(jobId);
};

export const getDownloadJobSnapshot = (jobId: string): DownloadProgressSnapshot | null => {
  return jobs.get(jobId)?.snapshot ?? null;
};

export const getDownloadJobFile = (
  jobId: string,
): { filename: string; fallbackFilename: string; pdfBuffer: Buffer } | null => {
  const job = jobs.get(jobId);
  if (!job || job.snapshot.stage !== "done" || !job.pdfBuffer || !job.snapshot.filename) {
    return null;
  }

  return {
    filename: job.snapshot.filename,
    fallbackFilename: job.fallbackFilename || "manga.pdf",
    pdfBuffer: job.pdfBuffer,
  };
};

export const subscribeToDownloadJob = (
  jobId: string,
  listener: (snapshot: DownloadProgressSnapshot) => void,
): (() => void) | null => {
  const job = jobs.get(jobId);
  if (!job) {
    return null;
  }

  listener(job.snapshot);
  if (
    job.snapshot.stage === "done" ||
    job.snapshot.stage === "cancelled" ||
    job.snapshot.stage === "error"
  ) {
    return () => {};
  }

  job.emitter.on("progress", listener);
  return () => {
    job.emitter.off("progress", listener);
  };
};
