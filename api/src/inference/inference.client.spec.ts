import type { AppConfig } from '../config/config';
import { InferenceClient, InferenceError, type SpaceApp } from './inference.client';

const config = {
  HF_SPACE: 'owner/mediscan-inference',
  HF_TOKEN: 'hf_test',
  MODEL_TIMEOUT_MS: 200,
  MODEL_RETRIES: 1,
} as AppConfig;

const ok = {
  predictions: [{ id: 0, name_en: 'Atelectasis', probability: 0.1 }],
  global_report: 'No acute findings.',
  unreliable: false,
  heatmap: { class_id: 0, mask_png_base64: 'AAAA' },
};

function client(predict: SpaceApp['predict']) {
  const connector = jest.fn(async () => ({ predict }));
  return { connector, c: new InferenceClient(config, connector) };
}

describe('InferenceClient (HF Space)', () => {
  it('викликає /analyze з файлом і параметрами, повертає першу відповідь', async () => {
    const predict = jest.fn(async () => ({ data: [ok] }));
    const { c, connector } = client(predict);
    const res = await c.analyze(Buffer.from('jpeg'), 'image/jpeg', {
      view: 'PA',
      threshold_method: 'f1',
      heatmapClass: 5,
    });
    expect(res).toEqual(ok);
    expect(connector).toHaveBeenCalledWith('owner/mediscan-inference', 'hf_test');
    const [endpoint, data] = predict.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(endpoint).toBe('/analyze');
    expect(data).toMatchObject({
      view: 'PA',
      threshold_method: 'f1',
      triage_target: '',
      heatmap_class: 5,
      with_heatmap: true,
    });
    expect((data.image as File).name).toBe('image.jpg');
    expect((data.image as File).type).toBe('image/jpeg');
  });

  it('повторює після збою й перепідключається', async () => {
    let n = 0;
    const predict = jest.fn(async () => {
      if (n++ === 0) throw new Error('ZeroGPU quota');
      return { data: [ok] };
    });
    const { c, connector } = client(predict);
    await expect(c.analyze(Buffer.from('png'), 'image/png')).resolves.toEqual(ok);
    expect(predict).toHaveBeenCalledTimes(2);
    expect(connector).toHaveBeenCalledTimes(2);
  });

  it('помилка вхідних даних: без повторів, client = true', async () => {
    const predict = jest.fn(async () => {
      throw new Error('Invalid file type. Please upload a file that is one of these formats');
    });
    const { c } = client(predict);
    const err = await c.analyze(Buffer.from('x'), 'image/png').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect((err as InferenceError).client).toBe(true);
    expect(predict).toHaveBeenCalledTimes(1);
  });

  it('тайм-аут після всіх спроб: модель недоступна', async () => {
    const predict = jest.fn(() => new Promise<never>(() => undefined));
    const { c } = client(predict);
    const err = await c.analyze(Buffer.from('x'), 'image/png').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect((err as InferenceError).client).toBe(false);
    expect((err as Error).message).toMatch(/timeout/);
    expect(predict).toHaveBeenCalledTimes(2);
  }, 10_000);

  it('несподівана відповідь — помилка', async () => {
    const { c } = client(jest.fn(async () => ({ data: [{ error: 'x' }] })));
    await expect(c.analyze(Buffer.from('x'), 'image/png')).rejects.toThrow('unexpected response');
  }, 10_000);

  it('метадані моделі зі знімка /v1/health', async () => {
    const { c } = client(jest.fn());
    const h = await c.health();
    expect(h.device).toBe('hf-space owner/mediscan-inference');
    const info = await c.modelInfo();
    expect(info.modelVersion).toBeTruthy();
    expect(Object.keys(info.thresholds ?? {}).length).toBeGreaterThan(0);
  });
});
