import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { strayReads } = createRequire(import.meta.url)('../../../tools/shader-branches.cjs') as { strayReads(code: string): [string, number, string][] };

/** a shader as three.js writes one: its variables, and what `main` does */
const shader = (body: string) => `var<private> a : f32;\nvar<private> b : f32;\nvar<private> c : vec2<f32>;\n\n@fragment\nfn main( @location( 0 ) v : vec3<f32> ) -> OutputStruct {\n${body}\n\treturn output;\n}`;
const stray = (body: string) => strayReads(shader(body)).map((f) => f[0]);

describe('values a shader reads before they are set (tools/shader-branches.cjs)', () => {
  it('finds one that only the branch beside it sets, and one read after the branch', () => {
    expect(stray('if ( ( v.x > 1.0 ) ) {\n a = 1.0;\n b = a;\n} else {\n b = ( a * 2.0 );\n}')).toEqual(['a']);
    expect(stray('if ( ( v.x > 1.0 ) ) {\n a = 1.0;\n}\nb = a;')).toEqual(['a']);
    expect(stray('if ( ( a > 1.0 ) ) {\n b = 1.0;\n}')).toEqual(['a']);
  });
  it('passes one that is set before the branch, in every branch, or in a loop', () => {
    expect(stray('a = 1.0;\nif ( ( v.x > 1.0 ) ) {\n b = a;\n} else {\n b = ( a * 2.0 );\n}\nc.x = b;')).toEqual([]);
    expect(stray('if ( ( v.x > 1.0 ) ) {\n a = 1.0;\n} else {\n if ( ( v.y > 1.0 ) ) {\n a = 2.0;\n } else {\n a = 3.0;\n }\n}\nb = a;')).toEqual([]);
    expect(stray('for ( var i : i32 = 0; i < 4; i ++ ) {\n a = 1.0;\n}\nb = a;')).toEqual([]);
  });
  it('finds a sum that a branch begins anew, after another branch or the code before it', () => {
    expect(stray('if ( ( v.x > 1.0 ) ) {\n a = 0.0;\n a = ( a + 1.0 );\n}\nif ( ( v.y > 1.0 ) ) {\n a = 0.0;\n a = ( a + 2.0 );\n}')).toEqual(['a']);
    expect(stray('c = vec2<f32>( 0.0, 0.0 );\nc = ( c + v.xy );\nif ( ( v.y > 1.0 ) ) {\n c = vec2<f32>( 0.0, 0.0 );\n}')).toEqual(['c']);
    expect(stray('a = 0.0;\nif ( ( v.x > 1.0 ) ) {\n a = ( a + 1.0 );\n}\nif ( ( v.y > 1.0 ) ) {\n b = 0.0;\n a = ( a + b );\n} else {\n b = 0.0;\n}\nc.x = b;')).toEqual([]);
  });
});
