const comparisons = new Map([
  ['crm', [8657016059, '3bd06472236c4132991d62ebea8575024c2b4644',
    '577d3f0dc698ecc3f02b52274993b609f6b07f5d', '9e09f5ffaf69e974317483cf25f64a5d40111f7b',
    '0a0cbdc08a86f5e848019bc87f8ecb098d2a4225', 'dpl_BrKKtovXSfvXoeGv3HfwrhzDckVb',
    'kopplas-2wcx85sym-enhancior.vercel.app']],
  ['kalkyl', [8657016243, '1b726fdfe2bc3ee837031737a689fa70cd168135',
    '659dd16b58e683de67e71665f2c31d96f9ca76ad', '71a9cc5a49f027e3ea316f0b7ce9dc63da1ae06b',
    'ba378fbbb76841306991712874c4e785448d5100', 'dpl_wRc65DKE3gMaiv4wQFyYtwSAmcjY',
    'kopplas-lbe1cwr5k-enhancior.vercel.app']],
]);

export function comparisonPins(key) {
  if (!comparisons.has(key)) throw Error('target');
  return Object.freeze(comparisons.get(key));
}
