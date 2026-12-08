// Diagnostic-only fixed General completion; never a full-General success alias.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import * as listIO from 'node:fs';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
export const BASE="b640296e75560c84c189e829353b2f85214e7624", REF="refs/heads/codex/diagnostic-e15-general-fixed77-isolated-list-20261208";
export const SELECTORS=Object.freeze(["tests/e2e/auth/auth-mail-callback.e2e.spec.ts","tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","tests/e2e/calendar-feed.e2e.spec.ts","tests/e2e/dashboard/dashboard-design.e2e.spec.ts","tests/e2e/my-day.e2e.spec.ts","tests/e2e/shared-field-surfaces.e2e.spec.ts","tests/e2e/time-reports.e2e.spec.ts","tests/e2e/scheduling-views.atdd.e2e.spec.ts:990"]);
export const EXPECTED=Object.freeze([{"file":"tests/e2e/auth/auth-mail-callback.e2e.spec.ts","line":96,"column":5,"titleSHA256":"edecf9632462099d7894d2d830de98848ff03d004d1794b4c16bffcc3c6ee620","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/auth-mail-callback.e2e.spec.ts","line":158,"column":5,"titleSHA256":"3d1410cb74cb9c020f01e54065579e716b7585dae5ded23434504dc78df74864","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/auth-mail-callback.e2e.spec.ts","line":198,"column":9,"titleSHA256":"0a0638d9b1288ef2fcb177e2fed3b7a11273deff7e98f82c05812aab32736d14","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/auth-mail-callback.e2e.spec.ts","line":198,"column":9,"titleSHA256":"941c1a2f4c20746cc15fd248a5b37ec8e672eb026240a108c4ce86aaaabe0a6c","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":69,"column":7,"titleSHA256":"9fc70e4b4ea6390c951d0f0fa8015509fa48054f275bf283cc9ab0f3d67264c9","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":76,"column":7,"titleSHA256":"897b7ced9b8d12fd9d8302e974456b2b22ec5a74c0966b8a2b0a079c18944021","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":83,"column":7,"titleSHA256":"5f6b359a5f0d274c0b65d2e97f703744d22a2627c7a4b045fc8c6b0175fe275f","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":96,"column":7,"titleSHA256":"c2d1b2111165f2f4c1d2ad9dcc5259849b2c790996723b122f004f2f798c1bd6","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":112,"column":7,"titleSHA256":"0a79534ad24b0d3b8e2cf2ed9ff2cd81152c6dcda356c4872bf64c286bd3a9b9","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":145,"column":9,"titleSHA256":"332b8f25c06d4dbac662f620ce531cea6de50a939380b3e0eb02829e532fa16a","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":228,"column":9,"titleSHA256":"b74083fa229afb9daff888ab01e736732124f264025c7804d912dc0dfe712977","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":228,"column":9,"titleSHA256":"d37717620aab7a9f49719d4586dbfb5cc246bf72438790188b781ceef116f5d7","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":296,"column":9,"titleSHA256":"18d25567727ac7bcc6c2bcc924fbc7cb86eb136e63d124cac5f351d8d60bbdba","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":296,"column":9,"titleSHA256":"2a7c1097c13365579a844a52362e2fbccefd7a8d0151ad7164f392d39ba602e0","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":394,"column":9,"titleSHA256":"a600d0e96f0b2a30e1581f57e5de09ef38b922e3ece7f0f0614f1dcc3f758e4e","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":394,"column":9,"titleSHA256":"faaaf5eeb0b8dfff86b61b4b2110944c8803e649d8a3296a25a743ea837e78ca","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":433,"column":9,"titleSHA256":"b76cb2cbc0a7f731acfd4f2a45859ed13a3a2bf3d9efdc02b517329294a082d0","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts","line":433,"column":9,"titleSHA256":"c984da323dcda8bfabeb541923d6560b34eaafef58c0c0dba46c5ade59fef587","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":59,"column":7,"titleSHA256":"a33adc9867071058e3f53ef9e5470701813ad817782fd048672fa83a7cd2d631","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":71,"column":7,"titleSHA256":"0109e18bfab0a286fb77ca663e1afdd11b4b9678d579a39cf8736efd92321ce9","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":86,"column":7,"titleSHA256":"a2bc1abfcb4b9fcf9e47b40cd5ac40b9f76bed9233791d07582db3b03477ad54","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":96,"column":7,"titleSHA256":"06b5ac3ee0132474732c685baf85ff75b1e5118afaff9983c2d74f7aec305e23","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":106,"column":7,"titleSHA256":"aa4f3b95014b5c72f3b365ff76424acd2449130f4cd3ce3f458797fd62761d64","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":202,"column":11,"titleSHA256":"57a91a1a6e06adedbfd1b36f7521d0bd9659a8fc86af51faa200b7fc4acd894c","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":202,"column":11,"titleSHA256":"6fbac801eaae96e0b28c92022eccaea0df1a88e58a608b6cc72f71d279a2c0c9","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":202,"column":11,"titleSHA256":"71099a04864ecf88384cf393d7bcfc4c753066c7ffc4080f78d51ec2b4af7d31","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":202,"column":11,"titleSHA256":"f4ee8691d4dc595ae1bb3bd920d1c89080967c84150aeb574f5bc6f251bd35ae","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":286,"column":7,"titleSHA256":"533325a7812678ffac0dddc0607996d9d203b9fb5329ae7cc34a91fa8138b128","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":302,"column":7,"titleSHA256":"7e7997485a060fef9ff25c2cc15c9783858c5444113262c428e4585f237f49a1","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":360,"column":7,"titleSHA256":"6e365db8614e80cffbb5a0f1c121f9e36aadf8c7fb617d442ad895b6d801e2f4","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":415,"column":7,"titleSHA256":"ebd34e17345942b830c0da1909076b23e2643b6f65f7eec0d86602aaa768861a","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":469,"column":9,"titleSHA256":"db34de54f95b428a5f8cc770738bba3e12d005dbd694b511d6624685c29d1455","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":469,"column":9,"titleSHA256":"fc2e7d3f74cdf7af9aeae4eeae2ecb6075b7c30530f06e976bb3108c6ed653b7","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":738,"column":9,"titleSHA256":"65a8a8f27a55c32a822077f22ba5ba6cf5b0e1261f348a45a06837cbb34053a6","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":738,"column":9,"titleSHA256":"7d86d6034ea9139e3eedb4b7bd16536e1bfdc283cf499dc8e9de8a1708c8b6e5","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":771,"column":9,"titleSHA256":"9a872a8609858ddd92ca209eedddcbe97c57ba4b0f99a39a8b5709bc5802b5f9","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":771,"column":9,"titleSHA256":"cb944b4030f48290f3bcb8e89f169a7662b5463edccb64918020e660d6583e76","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":792,"column":9,"titleSHA256":"345ed714b071c51ac53a4dfaf27d10d36df699b1ac004c533ed5024116f40b75","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":792,"column":9,"titleSHA256":"c9d24f037d7d8ae86bfd2093af937dd846c7be8745907d217cf647b04efce008","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":832,"column":9,"titleSHA256":"748af98310ada09242845eef491e428332eed8f4fdcaaa4764c9a41db4e4ff22","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":832,"column":9,"titleSHA256":"de298e4ce63973a54d596d689b43d327f84078412214688bf9c3240e64fe97fd","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":895,"column":9,"titleSHA256":"679451ac463586acbf3b5193426a5d419d9b9c85f172dae88ca54f067e522733","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":895,"column":9,"titleSHA256":"883f630ca73a3b0c7625b3e6f83484a3acd10e376c81a6ff7c1bbef329b5a434","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":962,"column":9,"titleSHA256":"0a00beb83c42e0df0883dccd05a9559e751d9be899c94af5eb4d077a5f34a432","project":"chromium","testIndex":0},{"file":"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts","line":962,"column":9,"titleSHA256":"230b80e88c350657c59e612556a98a40d08ee9386290e4a68eddea83ebccf723","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":73,"column":3,"titleSHA256":"8b2bac220c325c66e02be61240007dd7f37fcf943e355e1a3aef087a747855b6","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":138,"column":5,"titleSHA256":"76897193cdc2ba961256a3f03621c8823b128268f00717078691df89b04e3fe8","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":138,"column":5,"titleSHA256":"ae467e9bba63a249c1991ce323a5ee9bc213a3a6f0431516573e38ff2b8d59c7","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":138,"column":5,"titleSHA256":"f197277e75e70e4886d15b8da200d85c9c27e788174ce492d8d3e71d6ad9836b","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":162,"column":3,"titleSHA256":"adaec61572193a750c4be20cea6618f609e756697a4922cc6d782c28b39fb769","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":186,"column":3,"titleSHA256":"c6bbafa711d2749890f2db6ce5209e8ec74528a7988bedc6cd4ca9b04cb1aa1a","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":211,"column":3,"titleSHA256":"85588e492c9ff93f6bdb87bd0fcb19fe83bc6168e033993296fe48edf708bddc","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":269,"column":3,"titleSHA256":"6a7cb709578f31d8422f1d845124e503ca86fa840716be13953bdb8540d6553e","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":308,"column":5,"titleSHA256":"086381a9cf821f7b5af8e2f09982cba2b8f4a543841cabf71c3f2efb135b5e89","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":349,"column":3,"titleSHA256":"e703973fccb5df29f3f13250fb5d499395304528f0085332cae6e2a8645dadaa","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":366,"column":3,"titleSHA256":"1be1d2b15d260796fa180b3e04506235c64bf5f84c0327a5a3b4dfdc33a3fc34","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":388,"column":5,"titleSHA256":"1754e6f99ca3621b78e7ac6df201bae4af2befbe94f12d7499146de0dd8c1ec5","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":388,"column":5,"titleSHA256":"997d7858ce6382fefc21daf2874b13cf7d3447224b56e12feffad686909c91f7","project":"chromium","testIndex":0},{"file":"tests/e2e/calendar-feed.e2e.spec.ts","line":456,"column":3,"titleSHA256":"25c4623cc992923a2b968de3729072f89d7f8fa64a400c5a7e0ff7ba83c3c1ea","project":"chromium","testIndex":0},{"file":"tests/e2e/dashboard/dashboard-design.e2e.spec.ts","line":40,"column":7,"titleSHA256":"e57c9298fdd37e6ab9f0f4c51486aa30829eabbae88cd6eb444eb7b0f1ad0cf5","project":"chromium","testIndex":0},{"file":"tests/e2e/dashboard/dashboard-design.e2e.spec.ts","line":40,"column":7,"titleSHA256":"fd0dbc302200da80f054f2f067dfc9db7b26c267fc0078e598a3994dd9495c76","project":"chromium","testIndex":0},{"file":"tests/e2e/dashboard/dashboard-design.e2e.spec.ts","line":75,"column":5,"titleSHA256":"714036e7fdd2fe067db2cdf986129bfbdee5497c2db35bff9577a1dcfe31b3b5","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":809,"column":7,"titleSHA256":"fc12a7c71b8310fae39bbc29511c903754648efff61b901b323cc3383a4488ff","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":866,"column":7,"titleSHA256":"8721769a8b873ec592faecfdced3a56495cdbfc0954a237f6ec97b5fb220122c","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1081,"column":7,"titleSHA256":"cc079587b6cd0422347c77ae088349fdd99610b67c5eabf16fa923da475b863b","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1235,"column":7,"titleSHA256":"a3bbb9b18790a757ba939a93f5d041bfecb1a185c196bda84be111634ae91484","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1314,"column":7,"titleSHA256":"8958bd7f4be3fbfdd0eb1d48ac296c16c3760b97e9b762b34aa78e9a564c7ffb","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1354,"column":7,"titleSHA256":"d760045eef519188298ed1e1e3b6348da9695fcc25a30744126ad959663031a1","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1407,"column":7,"titleSHA256":"a567a44140a92435cecdc9f396291248c7f4ce9520287f87ef368754ebfc2fca","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1441,"column":7,"titleSHA256":"6ca46aa2afb71a9548e10b5820fc124707b11302028f32ab3ccb7a534ae767ed","project":"chromium","testIndex":0},{"file":"tests/e2e/my-day.e2e.spec.ts","line":1897,"column":3,"titleSHA256":"5b958a35a600d702815176100716c1f8ea6e9b56a61e24069453a2db1aa282ce","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":990,"column":1,"titleSHA256":"f674649b4f561f7df1890c5eb71288dee0dcb92b99a55bde64d86b3847ac2660","project":"chromium","testIndex":0},{"file":"tests/e2e/shared-field-surfaces.e2e.spec.ts","line":55,"column":35,"titleSHA256":"6e6666ff3607f41aab033440c86bd479a781fc408546821143d10cd4e103b074","project":"chromium","testIndex":0},{"file":"tests/e2e/shared-field-surfaces.e2e.spec.ts","line":55,"column":35,"titleSHA256":"c36ad0f8133ea261b318fdb9a9becdc894be18ab9bc8c3b6672f3f0114199416","project":"chromium","testIndex":0},{"file":"tests/e2e/time-reports.e2e.spec.ts","line":15,"column":7,"titleSHA256":"09b16262fc8d872db35a151c77c727eea07ec450600d5ccd74efbd46ad440da5","project":"chromium","testIndex":0},{"file":"tests/e2e/time-reports.e2e.spec.ts","line":87,"column":7,"titleSHA256":"3c74c95ee17e8d13c93aed50be44a9af44038f57b0882744265d6f844ff07ad1","project":"chromium","testIndex":0},{"file":"tests/e2e/time-reports.e2e.spec.ts","line":225,"column":7,"titleSHA256":"de9f9483f9ba47c470348eba1d273f7b8bc3f5fea89ae5a374e72e964e753c39","project":"chromium","testIndex":0}]);
export const PINS=Object.freeze({"package.json":{"sha256":"a64e7bcf1e3c3514871905b1522cd06c8d03179238079c8bbb2dd71d7f73c264","gitBlob":"5a303b5b21e8f5b8184fd95ce5a58a32043d9a94","bytes":2981},"playwright.config.ts":{"sha256":"82d974a9810ab79fc0b841fe2d83c7d341eed129198fa06181d864b989f0ee4d","gitBlob":"84e4938d445adde1cc7fbd4b5f422ad6096122bd","bytes":5271},"pnpm-lock.yaml":{"sha256":"d067d7f5c8fd23449ddbf5b8be5e608711d9ba50c8cd56d5a5a357adf9b1cea3","gitBlob":"751a3a7eff3b011da0abbb446573392209f1f8d3","bytes":162204},"scripts/ci/browser-runtime.mjs":{"sha256":"6e458a649d018c0dfff6ca7f536c94e58e6b936eba804e7df032e024b6156d28","gitBlob":"5e072009310055a6c8c2d204f1adabc3767be7ff","bytes":7169},"scripts/ci/with-calendar-feed-runtime.mjs":{"sha256":"0a4d3ce255296fa11cc45b1db43c357df2993e9e2ceaf94f57c486d4c7fa5674","gitBlob":"665de59e4b0859b9ae6c83d3dd98c202123ee4dd","bytes":64137},"scripts/verify/check-local-supabase-reset.mjs":{"sha256":"f543832ca08b09d675d76411ce66800d7ca7814213bd3155d8b5f950cd67a98d","gitBlob":"e09e5d0f89c1feeb5d4b3f7e7915208f723321b2","bytes":5183},"supabase/config.toml":{"sha256":"2e705621c89872cc0291e3ee54a08e55e072a14272b43e6248874650549bdfed","gitBlob":"83df3179be2226e8ceddeb7ba3429bfa2d4943a9","bytes":17832},"supabase/seed.sql":{"sha256":"a2d6f0ab9a1eb1e507971a0c936fd8f3b318550892ef8120fc41eb0a99c4f389","gitBlob":"3764665adcbcabd21e6857b311eb466d79c3244f","bytes":12710},"tests/e2e/auth/auth-mail-callback.e2e.spec.ts":{"sha256":"f30e20e9a3c6c9d37985308dd89f668832793ff040f6f5699d9051af38d01550","gitBlob":"28e1d725f87008ebca41a6ab4bc88186e16db20e","bytes":13759},"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts":{"sha256":"58f55da82b9ad4701edf10c632e0a00c08aa4434953a10c30d54b2949246c332","gitBlob":"d6ad6538d56e273419d8845e0db43e7b5eb5fafd","bytes":24407},"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts":{"sha256":"2b23fbd4bd6f7c4d11fa0e7c14ad914b209e2e8c6ca99e4086da3286f89e67da","gitBlob":"16b2d4f1c2f59d4090bcb8adb99872eded9bb03a","bytes":62256},"tests/e2e/calendar-feed.e2e.spec.ts":{"sha256":"ea3e477d12e2f76fea44c9ecba91f4d304b5b88160021548e0995f7e798e6d0f","gitBlob":"fd0a06c7e63fc414122799aba1dea845d8ab6b2a","bytes":28818},"tests/e2e/dashboard/dashboard-design.e2e.spec.ts":{"sha256":"8857ac9b434c4244da5ce4da49a64fc346f1370730f7cc738cc8818a4887b207","gitBlob":"3c766b7c654bf9c25b4ce9bec340a462bb8cc7a2","bytes":6226},"tests/e2e/global-setup.ts":{"sha256":"a970b722c29d37d87f83e29f33f9a78db0097201920916e5b5c32aa5bcd9705b","gitBlob":"c2d8568caa99445343dfcf56ae247b64466f3cab","bytes":58140},"tests/e2e/global-teardown.ts":{"sha256":"874c3f829358bd8df3e4ddc08119cb327a07bb17e215a6523a28a73561226428","gitBlob":"3bff9253ef2cccf31d5ecb448e949163cf935c39","bytes":3651},"tests/e2e/my-day.e2e.spec.ts":{"sha256":"9e2146e19ec35f0a2d22a85b7247cf79216172690e8e08155071c224cbe55bec","gitBlob":"5422f10379896818f4b13126adbd7012ddce3af8","bytes":140907},"tests/e2e/scheduling-views.atdd.e2e.spec.ts":{"sha256":"937d486d2d545f4e53b2299bca521eef9cc017dc17aaf2d74982e4b3739bc5bc","gitBlob":"126951166f75629aab1223fad6e57750980a897e","bytes":168708},"tests/e2e/shared-field-surfaces.e2e.spec.ts":{"sha256":"f93b537a9e9dad5fb9c7651ee290c64377cc3ce5121d240e792527d975bd0f71","gitBlob":"6f073ae9f83786c0d7d7285964936f04382c0078","bytes":22426},"tests/e2e/time-reports.e2e.spec.ts":{"sha256":"160fff5e126f712d66c8bcccc4c46efb1f0f0318dbc14851dcd67dfd4089fe69","gitBlob":"8845790da1abb103cface16d41ed2e1e1e6cbab4","bytes":21951},"tests/support/job-events-fetch-fault.cjs":{"sha256":"5c791f38626929e59e09128ed7b824d8abf807d076795f2f16257c04994d4a1e","gitBlob":"deca28460391b6f66ed1240623fc5c1e6176c25b","bytes":10586},"tests/support/test-env.ts":{"sha256":"03d3b8abaf7e7546321b4fa9ed444174fbe8abb27915c26991c6b577a6d515a0","gitBlob":"f30ddbeae604e9a383712edcea04fd2d8f4302cc","bytes":12006}});
const SELF='scripts/diagnostics/e15-general-fixed77.mjs', FLOW='.github/workflows/epic-15-general-fixed77.yml';
export const ARGS=Object.freeze(['exec','playwright','test',...SELECTORS,'--project=chromium','--workers=1','--retries=1','--reporter=json']);
const CAP=24*1024*1024;
const need=(ok)=>{if(!ok)throw Error('FIXED77_REFUSED');};
const digest=x=>createHash('sha256').update(x).digest('hex');
const key=c=>JSON.stringify([c.file,c.line,c.column,c.titleSHA256,c.project,c.testIndex]);
export function exactRows(report,cwd,listing,expected=EXPECTED){
  need(report && typeof report==='object' && Array.isArray(report.errors) && report.errors.length===0);
  const c=report.config, projects=c?.projects;
  need(c?.rootDir===join(cwd,'tests/e2e') && c.workers===1 && c.forbidOnly===true && Array.isArray(projects) && projects.length===1);
  need(projects[0].name==='chromium' && projects[0].retries===1 && projects[0].repeatEach===1 && projects[0].testDir===join(cwd,'tests/e2e'));
  need(Array.isArray(report.suites) && report.suites.length<=9);
  const out=[];let nodes=0;
  function walk(suites,depth){
    need(depth<=12 && Array.isArray(suites));
    for(const s of suites){
      need(++nodes<=400 && s && Array.isArray(s.specs));
      for(const spec of s.specs){
        need(typeof spec.file==='string' && !spec.file.includes('\\') && !spec.file.startsWith('/') && !spec.file.split('/').includes('..'));
        need(typeof spec.title==='string' && spec.title.length<=1000 && Array.isArray(spec.tests) && spec.tests.length===1);
        const t=spec.tests[0];
        need(t.projectName==='chromium' && t.expectedStatus==='passed' && Array.isArray(t.results) && t.results.length<3);
        need(Number.isSafeInteger(spec.line) && Number.isSafeInteger(spec.column));
        const r={file:'tests/e2e/'+spec.file,line:spec.line,column:spec.column,titleSHA256:digest(spec.title),project:'chromium',testIndex:0};
        if(listing)need(t.results.length===0);
        else{
          need(['expected','unexpected','flaky','skipped'].includes(t.status));
          r.outcome=t.status;r.ok=spec.ok===true;
          r.attempts=t.results.map((a,i)=>{
            need(a.retry===i && ['passed','failed','timedOut','skipped','interrupted'].includes(a.status) && Number.isFinite(a.duration) && a.duration>=0 && Array.isArray(a.errors));
            return {retry:a.retry,status:a.status,durationMs:a.duration,errorCount:a.errors.length};
          });
        }
        out.push(r);need(out.length<=77);
      }
      if(s.suites!==undefined)walk(s.suites,depth+1);
    }
  }
  walk(report.suites,0);
  const keys=out.map(key).sort(), wanted=expected.map(key).sort();
  need(out.length===77 && new Set(keys).size===77 && JSON.stringify(keys)===JSON.stringify(wanted));
  return out.sort((a,b)=>key(a).localeCompare(key(b)));
}
export function validCreation(env,event,head,parents,changes){
  need(env.GITHUB_REPOSITORY==='rthunborg/Kopplas' && env.GITHUB_EVENT_NAME==='push' && env.GITHUB_REF===REF && env.GITHUB_JOB==='general-fixed77');
  need(env.RUNNER_ENVIRONMENT==='github-hosted' && env.GITHUB_RUN_ATTEMPT==='1' && /^\d+$/.test(env.GITHUB_RUN_ID||''));
  need(env.GITHUB_ACTOR==='rthunborg' && env.GITHUB_ACTOR_ID==='53317458' && env.GITHUB_TRIGGERING_ACTOR==='rthunborg');
  need(/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||'') && head===env.GITHUB_SHA && parents===head+' '+BASE);
  need(event.created===true && event.deleted===false && event.forced===false && event.before==='0'.repeat(40) && event.after===head && event.ref===REF);
  need(event.repository?.full_name==='rthunborg/Kopplas' && event.sender?.login==='rthunborg' && event.sender?.id===53317458);
  need(changes==='M\t'+FLOW+'\nM\t'+SELF+'\n');
  need(env.CALENDAR_FEED_CI_BROWSER_SUITE===undefined && env.CALENDAR_FEED_CI_DISPOSABLE_STACK===env.GITHUB_RUN_ID+':1:general-fixed77');
}
async function sourceGate(){
  const cwd=process.cwd(),env=process.env;
  need(cwd===env.GITHUB_WORKSPACE && process.platform==='linux');
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',timeout:15000,maxBuffer:2e6});
  validCreation(env,JSON.parse(await readFile(env.GITHUB_EVENT_PATH,'utf8')),git('rev-parse','HEAD').trim(),git('rev-list','--parents','-n','1','HEAD').trim(),git('diff-tree','--no-commit-id','--name-status','-r','HEAD'));
  need(git('status','--porcelain','--untracked-files=no')==='');
  for(const [f,p] of Object.entries(PINS)){
    const b=await readFile(join(cwd,f));need(b.length===p.bytes && digest(b)===p.sha256);
    need(git('rev-parse','HEAD:'+f).trim()===p.gitBlob && git('ls-tree','HEAD','--',f).startsWith('100644 blob '+p.gitBlob+'\t'));
  }
  return cwd;
}
// A credential-free, bounded LIST cwd only. No application-checkout write/delete.
export function isolatedListFixture(cwd,env,observe=()=>{},io=listIO,uid=process.getuid?.(),pid=process.pid,resolveModule=spec=>createRequire(io.realpathSync(join(cwd,'node_modules/@playwright/test/package.json'))).resolve(spec)){
  const payload=Buffer.from('{}\n'),fds=[],directories=[];let root,rootFd,fileFd,fileIdentity,cli,prepared=false;
  const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino;
  const owned=(s,kind,mode)=>s&&!s.isSymbolicLink()&&(kind==='dir'?s.isDirectory():s.isFile())&&s.uid===uid&&Number.isSafeInteger(s.dev)&&Number.isSafeInteger(s.ino)&&s.ino>0&&(mode===undefined?(s.mode&0o022)===0:(s.mode&0o777)===mode);
  const absent=p=>{try{io.lstatSync(p);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}};
  const appAbsent=()=>need(absent(join(cwd,'tests/e2e/.auth'))&&absent(join(cwd,'tests/e2e/.auth/fixture.json')));
  const ref=fd=>'/proc/'+pid+'/fd/'+fd;
  function bindCLI(){
    observe('RUNTIME_BINDING_REFUSED');
    const rootModules=io.realpathSync(join(cwd,'node_modules'));
    const test=JSON.parse(io.readFileSync(join(cwd,'node_modules/@playwright/test/package.json'),'utf8'));
    const pkg=io.realpathSync(resolveModule('playwright/package.json'));
    need(test.version==='1.61.1'&&JSON.parse(io.readFileSync(pkg,'utf8')).version==='1.61.1'&&pkg.startsWith(rootModules+'/'));
    cli=io.realpathSync(join(dirname(pkg),'cli.js'));
    need(cli.startsWith(rootModules+'/')&&io.statSync(cli).isFile()&&digest(io.readFileSync(cli))==='5e79302a6aad7d835d92d5ae6b4244c91cf61b28e94d7917279090e6c231f7a1');
    observe('FIXTURE_REFUSED');
  }
  function openDirectory(path,logical){
    const fd=io.openSync(path,io.constants.O_RDONLY|io.constants.O_DIRECTORY|io.constants.O_NOFOLLOW);fds.push(fd);
    const s=io.fstatSync(fd);need(owned(s,'dir',0o700)&&same(s,io.lstatSync(logical))&&io.realpathSync(ref(fd))===logical);
    directories.push({fd,logical,identity:s});return fd;
  }
  function validate(){
    need(prepared);appAbsent();
    for(const d of directories)need(same(io.fstatSync(d.fd),d.identity)&&same(io.lstatSync(d.logical),d.identity)&&owned(io.fstatSync(d.fd),'dir',0o700)&&io.realpathSync(ref(d.fd))===d.logical);
    for(const [index,names]of [['tests'],['e2e'],['.auth'],['fixture.json']].entries())need(JSON.stringify(io.readdirSync(ref(directories[index].fd)).sort())===JSON.stringify(names));
    const s=io.fstatSync(fileFd),named=io.lstatSync(ref(directories[3].fd)+'/fixture.json');
    need(owned(s,'file',0o600)&&owned(named,'file',0o600)&&same(s,fileIdentity)&&same(named,fileIdentity)&&s.nlink===1&&named.nlink===1&&s.size===3);
    const b=Buffer.alloc(3);need(io.readSync(fileFd,b,0,3,0)===3&&b.equals(payload));
  }
  return{
    prepare(){
      need(Number.isSafeInteger(uid)&&uid>=0&&Number.isSafeInteger(pid)&&pid>0&&Number.isSafeInteger(io.constants.O_NOFOLLOW)&&io.constants.O_NOFOLLOW>0&&Number.isSafeInteger(io.constants.O_DIRECTORY)&&io.constants.O_DIRECTORY>0);
      bindCLI();appAbsent();const temp=env.RUNNER_TEMP;
      need(typeof temp==='string'&&isAbsolute(temp)&&io.realpathSync(temp)===temp&&owned(io.lstatSync(temp),'dir')&&temp!==cwd&&!temp.startsWith(cwd+'/'));
      root=io.mkdtempSync(join(temp,'e15-fixed77-list-'));
      need(root.startsWith(temp+'/e15-fixed77-list-')&&io.realpathSync(root)===root&&owned(io.lstatSync(root),'dir',0o700));
      rootFd=openDirectory(root,root);need(io.readdirSync(ref(rootFd)).length===0);
      let fd=rootFd,logical=root;
      for(const name of ['tests','e2e','.auth']){io.mkdirSync(ref(fd)+'/'+name,{mode:0o700});logical+='/'+name;fd=openDirectory(ref(fd)+'/'+name,logical);need(io.readdirSync(ref(fd)).length===0);}
      fileFd=io.openSync(ref(fd)+'/fixture.json',io.constants.O_RDWR|io.constants.O_CREAT|io.constants.O_EXCL|io.constants.O_NOFOLLOW,0o600);fds.push(fileFd);fileIdentity=io.fstatSync(fileFd);need(owned(fileIdentity,'file',0o600)&&fileIdentity.nlink===1);
      need(io.writeSync(fileFd,payload,0,3,0)===3);io.fsyncSync(fileFd);prepared=true;validate();
    },
    launch(args){validate();return{command:process.execPath,args:[cli,'test',...args.slice(3),'--config='+join(cwd,'playwright.config.ts')],cwd:ref(rootFd)};},
    finish(){try{validate();return true;}finally{let failed=false;for(const fd of [...fds].reverse()){try{io.closeSync(fd);}catch{failed=true;}}need(!failed);}},
  };
}

// Node leader and pnpm/Playwright descendants share the wrapper-owned group.
// Signals never start a second child; only the unchanged wrapper may terminate it.
export async function ownedDriver({cwd,env,spawnProcess=spawn,signalSource=process,forward=chunk=>process.stdout.write(chunk),parseRows=exactRows,fixtureFactory=isolatedListFixture,save=async data=>{
  await mkdir(join(cwd,'test-results'),{recursive:true,mode:0o700});
  const folder=join(cwd,'test-results/general-fixed77');await mkdir(folder,{recursive:false,mode:0o700});
  await writeFile(join(folder,'cases.json'),JSON.stringify(data)+'\n',{flag:'wx',mode:0o600});
}}){
  let cancelled=false,current,stage='LIST',outcome='NOT_RUN',rows=null;
  let listObservation='NOT_ATTEMPTED',listFixture='NOT_ATTEMPTED';
  const mark=()=>{cancelled=true;};signalSource.on('SIGINT',mark);signalSource.on('SIGTERM',mark);
  const childEnv={...env};delete childEnv.PLAYWRIGHT_JSON_OUTPUT_NAME;delete childEnv.PLAYWRIGHT_JSON_OUTPUT_FILE;delete childEnv.PLAYWRIGHT_JSON_OUTPUT_DIR;
  async function child(args,isList,listing){
    need(!cancelled);let bytes=0,chunks=[],overflow=false;
    let c;try{const selected=isList?listing.launch(args):{command:'pnpm',args,cwd};c=spawnProcess(selected.command,selected.args,{cwd:selected.cwd,env:childEnv,detached:false,shell:false,stdio:['ignore','pipe','pipe']});}catch(e){if(isList)listObservation='CHILD_LAUNCH_REFUSED';throw e;}current=c;
    const result=await new Promise((ok,bad)=>{
      c.stdout.on('data',chunk=>{bytes+=chunk.length;forward(chunk);if(bytes>CAP){overflow=true;chunks=[];}else if(!overflow)chunks.push(Buffer.from(chunk));});
      c.stderr.on('data',chunk=>forward(chunk));
      let spawnError=false;c.once('error',()=>{spawnError=true;});
      c.once('close',(code,signal)=>ok({code,signal,spawnError}));
    }).finally(()=>{current=undefined;});
    if(isList){
      listObservation=cancelled?'CHILD_CANCELLED':overflow?'OUTPUT_LIMIT':result.spawnError?'CHILD_LAUNCH_REFUSED':result.signal!==null?'CHILD_SIGNAL':result.code!==0?'CHILD_NONZERO':'NATIVE_JSON_REFUSED';
      need(result.code===0);
    }
    need(!cancelled && !overflow && !result.spawnError && result.signal===null);
    const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));chunks=[];
    if(isList)listObservation='NATIVE_IDENTITY_REFUSED';
    const projected=parseRows(parsed,cwd,isList);if(isList)listObservation='EXACT77_MATCHED';
    return {code:result.code,rows:projected};
  }
  try{
    const fixture=fixtureFactory(cwd,childEnv,value=>{listObservation=value;});
    try{
      listObservation='FIXTURE_REFUSED';fixture.prepare();listFixture='PRIVATE_CWD_READY';
      const list=await child([...ARGS,'--list'],true,fixture);need(list.code===0);
    }finally{
      try{listFixture=fixture.finish()?'PRIVATE_CWD_RETAINED_DISPOSABLE':'PRIVATE_CWD_UNVERIFIED';}
      catch(e){listFixture='PRIVATE_CWD_UNVERIFIED';throw e;}
    }
    need(listObservation==='EXACT77_MATCHED'&&listFixture==='PRIVATE_CWD_RETAINED_DISPOSABLE');
    stage='APPLICATION';const result=await child(ARGS,false);rows=result.rows;
    outcome=result.code===0 && rows.every(r=>r.ok && r.outcome==='expected' && r.attempts.length===1 && r.attempts[0].status==='passed')?'PASS':'FAIL';
    stage='COMPLETE';
  }catch{outcome=cancelled?'INTERRUPTED':'REFUSED';}
  finally{
    // Keep signal handlers until every child has emitted close; no leader exit
    // while an owned descendant could still be active.
    need(current===undefined);
    signalSource.removeListener('SIGINT',mark);signalSource.removeListener('SIGTERM',mark);
  }
  await save({schema:1,kind:'GENERAL_FIXED77_ADD_ON',sourceBase:BASE,diagnosticHead:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,job:'general-fixed77',stage,outcome,rows,listObservation,listFixture,originalGeneralGate:'FAILED_RETAINED',acceptanceCredit:false});
  return outcome==='PASS'?0:1;
}
async function main(){
  need(process.argv.length===3 && ['--run','--owned-browser-driver'].includes(process.argv[2]));
  const cwd=await sourceGate();
  if(process.argv[2]==='--owned-browser-driver')return ownedDriver({cwd,env:process.env});
  const {runCalendarFeedRuntime,launchOwned,BROWSER_ARGS}=await import('../ci/with-calendar-feed-runtime.mjs');
  let launches=0;
  const result=await runCalendarFeedRuntime({mode:'browser',cwd},{launch(command,args,env,observe){
    need(++launches===1 && command==='pnpm' && JSON.stringify(args)===JSON.stringify(BROWSER_ARGS));
    return launchOwned(process.execPath,[join(cwd,SELF),'--owned-browser-driver'],env,cwd,observe);
  }});
  const r=result.receipt;
  await mkdir(join(cwd,'test-results/general-fixed77'),{recursive:true,mode:0o700});
  await writeFile(join(cwd,'test-results/general-fixed77/lifecycle.json'),JSON.stringify({schema:1,kind:'GENERAL_FIXED77_CUSTODY',head:process.env.GITHUB_SHA,sourceBase:BASE,runId:process.env.GITHUB_RUN_ID,job:'general-fixed77',wrapperExitCode:result.exitCode,keyDeleted:r.keyDeleted,dbClosed:r.dbClosed,keyOutcome:r.keyOutcome,failures:r.failures,childExitCodes:r.childExitCodes,originalGeneralGate:'FAILED_RETAINED',acceptanceCredit:false})+'\n',{flag:'wx',mode:0o600});
  return result.exitCode;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{process.exitCode=await main();}catch{process.stderr.write('GENERAL_FIXED77_REFUSED\n');process.exitCode=1;}
}
