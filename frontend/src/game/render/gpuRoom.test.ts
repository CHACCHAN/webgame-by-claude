import { describe, expect, it } from 'vitest';
import { PROMISED, limitsFor, roomOf } from './gpuRoom';

describe('the room a shader has', () => {
  it('asks for nothing on a machine that has only what all have', () => {
    expect(roomOf(undefined)).toEqual(PROMISED);
    expect(limitsFor(roomOf({ maxSampledTexturesPerShaderStage: 16, maxInterStageShaderVariables: 16, maxStorageBuffersPerShaderStage: 8 }))).toEqual({});
  });
  it('takes what the card has, up to what the game has a use for', () => {
    expect(roomOf({ maxSampledTexturesPerShaderStage: 1000, maxInterStageShaderVariables: 28, maxStorageBuffersPerShaderStage: 10 })).toEqual({ textures: 48, varyings: 28, storage: 10 });
    expect(limitsFor({ textures: 32, varyings: 16, storage: 8 })).toEqual({ maxSampledTexturesPerShaderStage: 32 });
  });
});
