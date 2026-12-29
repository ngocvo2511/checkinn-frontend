import assert from 'node:assert/strict';
import test from 'node:test';
import { matchCities } from '../lib/travel/city-match.ts';

const province = (id, name) => ({ id, name, type: 'PROVINCE' });
const city = (id, name, parentName) => ({ id, name, parentName, type: 'CITY' });
const catalog = [
  province('p-dn', 'Đà Nẵng'), city('c-dn', 'Đà Nẵng', 'Đà Nẵng'),
  province('p-kh', 'Khánh Hòa'), city('c-nt', 'Nha Trang', 'Khánh Hòa'), city('c-cr', 'Cam Ranh', 'Khánh Hòa'), city('c-pr', 'Phan Rang', 'Khánh Hòa'),
  province('p-empty', 'Tuyên Quang'),
];
const ids = (term, locations = catalog) => matchCities(locations, term).map(item => item.id);

test('a name shared by a province and a city gives only the city', () => {
  assert.deepEqual(ids('Đà Nẵng'), ['c-dn']);
});

test('a province name gives its cities', () => {
  assert.deepEqual(ids('Khánh Hòa'), ['c-nt', 'c-cr', 'c-pr']);
});

test('accents and letter case are ignored', () => {
  assert.deepEqual(ids('da nang'), ['c-dn']);
  assert.deepEqual(ids('  KHANH HOA '), ['c-nt', 'c-cr', 'c-pr']);
  assert.deepEqual(ids('Đà Nẵng'.normalize('NFD')), ['c-dn']);
});

test('a province without cities gives nothing', () => {
  assert.deepEqual(ids('Tuyên Quang'), []);
  assert.deepEqual(ids('   '), []);
});

test('cities matched by their own name come before cities matched by province', () => {
  const locations = [city('by-province', 'Bảo Lộc', 'Lâm Đồng'), city('by-name', 'Lâm Hà', 'Đắk Lắk')];
  assert.deepEqual(ids('lam', locations), ['by-name', 'by-province']);
});

test('at most eight cities are suggested', () => {
  const locations = Array.from({ length: 12 }, (_, n) => city(`c${n}`, `Thị xã ${n}`, 'Tỉnh'));
  assert.equal(matchCities(locations, 'thi xa').length, 8);
});
