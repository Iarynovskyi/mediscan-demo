import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_CONFIG, type AppConfig } from '../config/config';
import { classAccuracy, type ClassAccuracy } from '../common/model-quality';
import type { InputWarning, Prediction, RemovedSentence, Triage } from '../common/types';
import snapshot from '../model/inference-health.json';

export interface SpaceHeatmap {
  class_id: number;
  name_en: string;
  png_base64: string;
  mask_png_base64?: string;
  device?: string;
  note?: string | null;
}

export interface AnalyzeResponse {
  status: string;
  global_report: string;
  predictions: Prediction[];
  removed_sentences: RemovedSentence[];
  input_warnings: InputWarning[];
  ood_score: number | null;
  unreliable: boolean;
  triage: Triage | null;
  threshold_method?: string;
  heatmap?: SpaceHeatmap | null;
  timing_ms?: Record<string, number>;
}

export interface AnalyzeOptions {
  threshold_method?: string;
  triage_target?: string;
  view?: string;
  heatmapClass?: number | null;
  withHeatmap?: boolean;
}

export interface InferenceHealth {
  status?: string;
  version?: string;
  device?: string;
  threshold_method?: string;
  triage_target?: number | null;
  threshold_methods?: string[];
  triage_points?: Record<string, { sensitivity?: number; specificity?: number; deferred_share?: number }>;
  triage_points_test?: Record<
    string,
    { sensitivity?: number; specificity?: number; deferred_share?: number; missed_abnormal?: number }
  >;
  triage_points_test_by_labels?: Record<
    string,
    Record<string, { sensitivity?: number; deferred_share?: number }>
  >;
  xray_gate?: {
    threshold: number;
    soft_threshold: number | null;
    input_size: number;
    arch?: string | null;
  } | null;
  nlp_loaded?: boolean;
  input_guard_version?: number;
  model_card?: { classifier?: { run?: string; weights_md5?: string } } & Record<string, unknown>;
  thresholds?: Record<string, Record<string, number>>;
  class_stats?: Record<string, { prevalence: number; source?: string }> | null;
}

export interface ModelInfo {
  modelVersion: string;
  inferenceVersion: string;
  thresholdMethod: string;
  triageTarget: number | null;
  inputGuardVersion: number;
  accuracy: Record<string, ClassAccuracy> | null;
  thresholds: Record<string, Record<string, number>> | null;
  classStats: Record<string, { prevalence: number; source?: string }> | null;
}

export class InferenceError extends Error {
  constructor(
    message: string,
    readonly client = false,
  ) {
    super(message);
    this.name = 'InferenceError';
  }
}

export interface SpaceApp {
  predict(endpoint: string, data: Record<string, unknown>): Promise<{ data: unknown }>;
}

export type SpaceConnector = (space: string, token: string) => Promise<SpaceApp>;

export const SPACE_CONNECTOR = Symbol('SPACE_CONNECTOR');

export const connectSpace: SpaceConnector = async (space, token) => {
  const { Client, handle_file } = await import('@gradio/client');
  const app = await Client.connect(space, { token: token as `hf_${string}` });
  return {
    predict: (endpoint, data) =>
      app.predict(endpoint, data.image instanceof Blob ? { ...data, image: handle_file(data.image) } : data),
  };
};

const CLIENT_ERRORS = [
  /не є зображенням/i,
  /invalid file type/i,
  /not in the list of choices/i,
  /threshold_method|triage_target|view має/i,
];

export function modelInfoFrom(h: InferenceHealth): ModelInfo {
  const cls = h.model_card?.classifier ?? {};
  return {
    modelVersion: [cls.run ?? 'unknown', cls.weights_md5?.slice(0, 8)].filter(Boolean).join(' · '),
    inferenceVersion: h.version ?? '',
    thresholdMethod: h.threshold_method ?? '',
    triageTarget: typeof h.triage_target === 'number' ? h.triage_target : null,
    inputGuardVersion: h.input_guard_version ?? 0,
    accuracy: classAccuracy(h.model_card),
    thresholds: h.thresholds ?? null,
    classStats: h.class_stats ?? null,
  };
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const t = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new InferenceError(`${what}: timeout ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

@Injectable()
export class InferenceClient {
  private readonly log = new Logger('Model');
  private readonly health_: InferenceHealth;
  private readonly info: ModelInfo;
  private app: Promise<SpaceApp> | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SPACE_CONNECTOR) private readonly connector: SpaceConnector,
  ) {
    const rest: InferenceHealth & { dicom?: unknown } = { ...(snapshot as InferenceHealth) };
    delete rest.dicom;
    this.health_ = { ...rest, device: `hf-space ${config.HF_SPACE}` };
    this.info = modelInfoFrom(this.health_);
  }

  private connect(): Promise<SpaceApp> {
    this.app ??= withTimeout(
      this.connector(this.config.HF_SPACE, this.config.HF_TOKEN),
      this.config.MODEL_TIMEOUT_MS,
      'HF Space connect',
    ).catch((e: unknown) => {
      this.app = null;
      throw e instanceof InferenceError
        ? e
        : new InferenceError(`Model service unavailable: ${(e as Error).message}`);
    });
    return this.app;
  }

  async analyze(image: Buffer, contentType: string, opts: AnalyzeOptions = {}): Promise<AnalyzeResponse> {
    const file = new File([new Uint8Array(image)], contentType === 'image/jpeg' ? 'image.jpg' : 'image.png', {
      type: contentType,
    });
    const payload = {
      image: file,
      view: opts.view ?? 'auto',
      threshold_method: opts.threshold_method ?? '',
      triage_target: opts.triage_target ?? '',
      heatmap_class: opts.heatmapClass ?? -1,
      with_heatmap: opts.withHeatmap ?? true,
    };
    let last: unknown;
    for (let attempt = 0; attempt <= this.config.MODEL_RETRIES; attempt++) {
      try {
        const app = await this.connect();
        const res = await withTimeout(
          app.predict('/analyze', payload),
          this.config.MODEL_TIMEOUT_MS,
          'HF Space',
        );
        const body = (Array.isArray(res.data) ? res.data[0] : res.data) as AnalyzeResponse | undefined;
        if (!body?.predictions) throw new InferenceError('HF Space: unexpected response');
        return body;
      } catch (e) {
        const msg = (e as { message?: string }).message ?? String(e);
        if (CLIENT_ERRORS.some((re) => re.test(msg))) throw new InferenceError(msg, true);
        last = e;
        this.app = null;
        if (attempt < this.config.MODEL_RETRIES) {
          this.log.warn(`HF Space: спроба ${attempt + 1} невдала (${msg}), повтор`);
          await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        }
      }
    }
    const msg = (last as { message?: string })?.message ?? String(last);
    throw last instanceof InferenceError ? last : new InferenceError(`Model service unavailable: ${msg}`);
  }

  async wake(): Promise<{ space: string; connectMs: number }> {
    const t0 = performance.now();
    this.app = null;
    await this.connect();
    return { space: this.config.HF_SPACE, connectMs: Math.round(performance.now() - t0) };
  }

  health(): Promise<InferenceHealth> {
    return Promise.resolve(this.health_);
  }

  modelInfo(): Promise<ModelInfo> {
    return Promise.resolve(this.info);
  }
}
