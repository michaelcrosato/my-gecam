export interface SavedClip { blob: Blob; seconds: number; name: string }
export class Recorder {
  static create(o: { device: GPUDevice; audio?: AudioNode | null; width?: number; height?: number; fps?: number; keep?: number; whole?: boolean; bitrate?: number; onError?: (e: Error) => void }): Promise<Recorder>;
  static codecs(o: { width: number; height: number; fps: number; bitrate: number; sampleRate?: number }): Promise<{ video: unknown; audio: unknown } | null>;
  static download(clip: SavedClip): void;
  frame(picture: GPUTexture | GPUCanvasContext, time?: number, shape?: number): boolean;
  rest(): void;
  readonly seconds: number;
  readonly stats: { frames: number; encoded: number; droppedBusy: number; droppedQueue: number; bytes: number; soundGaps: number };
  readonly width: number;
  readonly height: number;
  clip(seconds?: number, name?: string): SavedClip;
  flush(): Promise<void>;
  end(): Promise<void>;
  close(): void;
}
