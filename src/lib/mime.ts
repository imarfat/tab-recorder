// Encoder boundary: future encoders must preserve incremental, durable chunk writes.
export interface RecordingEncoder {
  mimeType: string;
  extension: 'webm';
  create(stream: MediaStream, bitrate: number): MediaRecorder;
}
export function nativeEncoder(): RecordingEncoder {
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  if (!mimeType)
    throw new Error(
      'This browser cannot record WebM audio. Please update Chrome.',
    );
  return {
    mimeType,
    extension: 'webm',
    create: (stream, bitrate) =>
      new MediaRecorder(stream, { mimeType, audioBitsPerSecond: bitrate }),
  };
}
