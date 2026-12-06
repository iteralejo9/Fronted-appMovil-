import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join,extname} from 'node:path';

// Todo archivo de texto en UTF-8 sin BOM (AGENTS.md §6). Detecta texto guardado dos veces
// (UTF-8 leído como Windows-1252), p. ej. "Ã" seguido de "¡" en lugar de "á". Construido con códigos para no detectarse a sí mismo.
const ch=(...codes:number[])=>String.fromCharCode(...codes);
const MOJIBAKE=new RegExp(`[${ch(0xC2)}-${ch(0xC5)}][${ch(0x80)}-${ch(0xBF)}${ch(0x2018)}-${ch(0x201E)}${ch(0x2020)}-${ch(0x2026)}${ch(0x20AC)}${ch(0x2122)}]|${ch(0xE2,0x20AC)}|${ch(0xFFFD)}`);
const TEXT=new Set(['.ts','.tsx','.js','.cjs','.mjs','.json','.md']);
const ROOTS=['app','src','tests','docs'];

function files(dir:string):string[]{
 return readdirSync(dir).flatMap(name=>{const path=join(dir,name);return statSync(path).isDirectory()?files(path):TEXT.has(extname(name))?[path]:[]});
}

test('archivos de texto en UTF-8 válido, sin BOM y sin mojibake',()=>{
 const problems:string[]=[];
 for(const path of ROOTS.flatMap(root=>{try{return files(root)}catch{return []}})){
  const bytes=readFileSync(path);
  if(bytes[0]===0xEF&&bytes[1]===0xBB&&bytes[2]===0xBF)problems.push(`${path}: BOM`);
  let text:string;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{problems.push(`${path}: no es UTF-8`);continue}
  text.split('\n').forEach((line,i)=>{if(MOJIBAKE.test(line))problems.push(`${path}:${i+1}: mojibake`)});
 }
 assert.deepEqual(problems,[]);
});
