// Vigila la ARQUITECTURA EN CAPAS: cada capa solo puede depender de lo que le corresponde.
//   api  -> (domain)                    HTTP; recibe la lógica ya construida, no la importa
//   logic -> domain                     reglas de negocio; sin Express, sin Mongoose, sin acceso directo a los datos
//   data -> domain                      persistencia; sin Express ni lógica
//   domain -> nada                      núcleo compartido
// Solo composition.js (la raíz de composición) conoce las tres a la vez.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', 'src');
const archivos = dir => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap(e => (e.isDirectory() ? archivos(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));
// Dependencias de un archivo: paquetes npm y capas internas a las que llega con require('./…')
function dependencias(file) {
  const codigo = fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...codigo.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]).map(dep => {
    if (!dep.startsWith('.')) return { tipo: 'npm', nombre: dep };
    const destino = path.relative(SRC, path.resolve(path.dirname(file), dep)).split(path.sep);
    return { tipo: 'capa', nombre: destino[0] };
  });
}
const de = capa => archivos(path.join(SRC, capa)).map(f => ({ f: path.relative(SRC, f), deps: dependencias(f) }));
const npm = lista => lista.flatMap(a => a.deps.filter(d => d.tipo === 'npm').map(d => ({ f: a.f, n: d.nombre })));
const capas = lista => lista.flatMap(a => a.deps.filter(d => d.tipo === 'capa').map(d => ({ f: a.f, n: d.nombre })));

describe('Arquitectura en capas', () => {
  it('la capa LÓGICA no usa Express, Mongoose, JWT ni conoce las capas API o datos', () => {
    const L = de('logic');
    expect(L.length).toBeGreaterThan(5);
    const prohibidos = ['express', 'mongoose', 'jsonwebtoken', 'cookie-parser', 'helmet', 'express-rate-limit', 'nodemailer', 'google-auth-library'];
    expect(npm(L).filter(d => prohibidos.includes(d.n))).toEqual([]);
    expect(capas(L).filter(d => !['domain', 'logic'].includes(d.n))).toEqual([]);
  });

  it('la capa de DATOS no usa Express ni conoce la lógica ni la API', () => {
    const D = de('data');
    expect(npm(D).filter(d => ['express', 'jsonwebtoken', 'cookie-parser', 'helmet'].includes(d.n))).toEqual([]);
    expect(capas(D).filter(d => !['domain', 'data'].includes(d.n))).toEqual([]);
  });

  it('Mongoose solo aparece dentro de data/mongo', () => {
    const fuera = [...de('api'), ...de('logic'), ...de('domain'), ...de('integrations'), ...de('data').filter(a => !a.f.startsWith('data/mongo'))];
    expect(npm(fuera).filter(d => d.n === 'mongoose')).toEqual([]);
  });

  it('la capa API no usa Mongoose ni importa los datos ni la lógica (le llegan inyectadas)', () => {
    const A = de('api');
    expect(npm(A).filter(d => d.n === 'mongoose')).toEqual([]);
    expect(capas(A).filter(d => !['domain', 'api', 'config'].includes(d.n))).toEqual([]);
  });

  it('el dominio compartido no depende de ninguna otra capa ni de paquetes externos', () => {
    const M = de('domain');
    expect(npm(M)).toEqual([]);
    expect(capas(M).filter(d => d.n !== 'domain')).toEqual([]);
  });

  it('solo la raíz de composición conecta las tres capas', () => {
    const c = dependencias(path.join(SRC, 'composition.js')).filter(d => d.tipo === 'capa').map(d => d.nombre);
    expect(c).toEqual(jasmine.arrayContaining(['data', 'logic', 'api']));
  });
});

// ---- Frontend: capa de presentación (public/js/ui) y cliente de la API (public/js/api) ----
describe('Arquitectura del frontend', () => {
  const JS = path.join(__dirname, '..', '..', 'public', 'js');
  const leer = dir => archivos(path.join(JS, dir)).map(f => ({ f: path.relative(JS, f), src: fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '') }));

  it('solo api/http.js usa fetch: el resto de la interfaz habla con el servidor a través del cliente de la API', () => {
    const conFetch = [...leer('api'), ...leer('ui')].filter(a => /\bfetch\s*\(/.test(a.src)).map(a => a.f);
    expect(conFetch).toEqual([path.join('api', 'http.js')]);
  });

  it('el cliente de la API no toca el DOM ni el almacenamiento del navegador', () => {
    const A = leer('api');
    expect(A.length).toBeGreaterThanOrEqual(7);
    expect(A.filter(a => /\b(document|window|localStorage|sessionStorage|querySelector)\b|\$\(/.test(a.src)).map(a => a.f)).toEqual([]);
  });

  it('la presentación solo importa el cliente por su punto de entrada (api/index.js)', () => {
    const malos = leer('ui').flatMap(a => [...a.src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m => ({ f: a.f, dep: m[1] })))
      .filter(d => d.dep.includes('/api/') && !d.dep.endsWith('/api/index.js'));
    expect(malos).toEqual([]);
  });

  it('el cliente de la API no depende de la presentación', () => {
    const malos = leer('api').flatMap(a => [...a.src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m => ({ f: a.f, dep: m[1] }))).filter(d => d.dep.includes('/ui/'));
    expect(malos).toEqual([]);
  });
});
