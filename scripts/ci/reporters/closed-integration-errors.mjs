/** Closed runner telemetry only. No raw error/log output or native status override. */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, openSync, writeSync, closeSync, fsyncSync, lstatSync, fstatSync, readSync, realpathSync, constants, mkdtempSync, chmodSync } from 'node:fs';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const INDEX = [
    { "id": "INT0001", "path": "tests/integration/calendar-feed/public-feed.int.test.ts", "sha256": "a6fb0d16d8dffaac67caf1d15bea34fafc8feae7a592788468bf47edcdf63bc3" },
    { "id": "INT0002", "path": "tests/integration/commands/accept-quote-and-create-job.int.test.ts", "sha256": "17a0afbdd234abe4702dddae5cb04debc2f56d0f45075021c0ec5f769a17995c" },
    { "id": "INT0003", "path": "tests/integration/commands/acceptance-evidence-link.int.test.ts", "sha256": "cf5534056367b2ca4f1cb6aa73f11ff292fcf35326b953eb29424dc7e91b54fb" },
    { "id": "INT0004", "path": "tests/integration/commands/accepted-record-lock.int.test.ts", "sha256": "8c79a53d49f93614c13c19111c192adc0bb85bf4fc5cfe519080b521f95f2162" },
    { "id": "INT0005", "path": "tests/integration/commands/admin-invitation-retry-flow.test.ts", "sha256": "eab2ee6a0cdf509f904016a0c713938bba6c0f5494239732e3f15a9a1bf514e8" },
    { "id": "INT0006", "path": "tests/integration/commands/admin-user-management.int.test.ts", "sha256": "71afe0e2602a3500bd1b5bdda340b587b9aa7af32ee95ee5551611e5d1d48349" },
    { "id": "INT0007", "path": "tests/integration/commands/audit-actor-on-delete-set-null.int.test.ts", "sha256": "807298a0ef59ebfec8cf7049b43678c241f72c6cf41dcad16ca9b2cce17676b9" },
    { "id": "INT0008", "path": "tests/integration/commands/audit-anon-isolation.int.test.ts", "sha256": "2215be5dd114cd54eaca0ac9c9c5fff9c0515bf1749ab10150a6145ef0d0e2a5" },
    { "id": "INT0009", "path": "tests/integration/commands/audit-append-only.int.test.ts", "sha256": "4836ce6263c4ee8a8d98a45f452bd37ae3ef02bcd867e6927a715af92dba8cce" },
    { "id": "INT0010", "path": "tests/integration/commands/audit-metadata-hygiene-e2e.int.test.ts", "sha256": "040508616aa5ec47a26f6e3964aaa68ae116c2267c138a3f0f5cad784f77838a" },
    { "id": "INT0011", "path": "tests/integration/commands/booking-conflicts.int.test.ts", "sha256": "1dfa9abcf85aa036f2a9ff83bd3fe5f6785187b73cd4e077a4dce74a1b9c17bb" },
    { "id": "INT0012", "path": "tests/integration/commands/booking-editor-review-fixes.int.test.ts", "sha256": "e6ab178f5c79c4f684e8d5fccce069db669d62733f7d5438c722a3c079c30beb" },
    { "id": "INT0013", "path": "tests/integration/commands/booking-editor-round2.int.test.ts", "sha256": "800cd980ba04db0b2acb9bca862bb38dd6b05c58691215139a7f20516dde038f" },
    { "id": "INT0014", "path": "tests/integration/commands/booking-editor.int.test.ts", "sha256": "1c4c130d5f4500f1def12ab9f09e71f0670f99ec3476d3a1abf8f8124cde7a84" },
    { "id": "INT0015", "path": "tests/integration/commands/booking-series.int.test.ts", "sha256": "86bd08370eb0ffae251665d0fc44ba37a066ef66630af6d5e12c0e8ca1f48871" },
    { "id": "INT0016", "path": "tests/integration/commands/bookings-replay-authority.int.test.ts", "sha256": "36cfd64d2e39d413b3461f29a45feffecfd45342865cfe9e72c588aedaf8f56e" },
    { "id": "INT0017", "path": "tests/integration/commands/bookings.int.test.ts", "sha256": "11328433170b272258209f8f666b0afc566467f29fb69ab911f4cdb0bc3ab6e6" },
    { "id": "INT0018", "path": "tests/integration/commands/calculation-commands.int.test.ts", "sha256": "f8ee1a863267a4ffddd20082e3a20c21422aab5ef8f0945228ccb468ad0b408c" },
    { "id": "INT0019", "path": "tests/integration/commands/calculation-editor-safety-fixture.ts", "sha256": "77dc399f70f44a5d8ca11d611e974e06753c4872b5e419c06c33e9cd74e952bd" },
    { "id": "INT0020", "path": "tests/integration/commands/calculation-mutation-safety.int.test.ts", "sha256": "fac53297957a77e51e0ef595f2b211458b17b19d96beaa64ee72c3baef4b8135" },
    { "id": "INT0021", "path": "tests/integration/commands/calculation-parent-ownership.int.test.ts", "sha256": "0d897dbfb7c8105404aab006faf6e8e485cbe351f93ebabaca713e68b3a597e8" },
    { "id": "INT0022", "path": "tests/integration/commands/calculation-row-source.int.test.ts", "sha256": "761d1acf22fcbe2775e6b6154df45db4378b37da8b1654da7bf838e89f02213b" },
    { "id": "INT0023", "path": "tests/integration/commands/calendar-feed.int.test.ts", "sha256": "6ae0f1c2008f7e613151b2b2a6fd228a36f574453c8883a973f78760b1450169" },
    { "id": "INT0024", "path": "tests/integration/commands/capture-quote-acceptance.int.test.ts", "sha256": "97be1e994af2577c08e556d3912f637e69645859219a5e184ddb615c1c23c739" },
    { "id": "INT0025", "path": "tests/integration/commands/conflict-resolver.int.test.ts", "sha256": "b848d9e566f7666a5590256fec7e7b5983e0f873771824feece02e04b2d58a09" },
    { "id": "INT0026", "path": "tests/integration/commands/create-job.int.test.ts", "sha256": "95370d237a115f9dc5babaaccc88bf60480e80454e0ee6635c5f28a6cdd8296e" },
    { "id": "INT0027", "path": "tests/integration/commands/create-new-quote-version.int.test.ts", "sha256": "90b61cdacbf547a4c2d3dda3d3131f8f412606df7771d70b5bf96e838129bf94" },
    { "id": "INT0028", "path": "tests/integration/commands/crm-command-coverage.int.test.ts", "sha256": "4f4b529a55bc8e33dc0f567a160facc75f46e10c3d3c854b20503e9c094b30c7" },
    { "id": "INT0029", "path": "tests/integration/commands/crm-customer-commands.int.test.ts", "sha256": "c96ddbec77c32668b1655694fd9ce5c627b2be10b2084c767338ade096a5a14a" },
    { "id": "INT0030", "path": "tests/integration/commands/crm-parent-ownership.int.test.ts", "sha256": "96fdea2c942eb2a61fb3e0a14737cc750bb3004187a833b727976905cd24e13a" },
    { "id": "INT0031", "path": "tests/integration/commands/disabled-membership-no-access.int.test.ts", "sha256": "acfa4631c941e749032499c70dcd30e11d33877a3562c61f90eb39ebdbdc14bf" },
    { "id": "INT0032", "path": "tests/integration/commands/documents-lifecycle-lock-races.int.test.ts", "sha256": "ee99a43084e43535da5a9821e65576c4ef0680c63b23d95b4042229fcdab4a54" },
    { "id": "INT0033", "path": "tests/integration/commands/documents-lifecycle.int.test.ts", "sha256": "053eab3dbbab93686ce4c8cca26698caedf71c216bc1a123ee3b7e67609184bf" },
    { "id": "INT0034", "path": "tests/integration/commands/documents-signed-access-lock-races.int.test.ts", "sha256": "dc48ade776f4c332988db7616be70796047949e6e7875caf1d18b27faf00e3c2" },
    { "id": "INT0035", "path": "tests/integration/commands/documents-signed-access.int.test.ts", "sha256": "bdd4d93dd9955ff2994f5e320ed660bffa4b39a3ec4d8edf8fcfab83d45547e8" },
    { "id": "INT0036", "path": "tests/integration/commands/envelope-audit-write.int.test.ts", "sha256": "718f9100101977f5fdede5081c3e915b636dfcd2a290503ac65d121449f9a821" },
    { "id": "INT0037", "path": "tests/integration/commands/envelope-failure-modes.int.test.ts", "sha256": "b863f23ed30a0a929eb46a8fd439738378056e15419f70edfbd0969fca084868" },
    { "id": "INT0038", "path": "tests/integration/commands/file-audit-events.int.test.ts", "sha256": "9a10dc373131797e34bc485fb0ff5b281f9029c6261596d97e42ce1acc2c347d" },
    { "id": "INT0039", "path": "tests/integration/commands/file-link-lock.int.test.ts", "sha256": "b553157557e19917e9babb79950752b9acd8e6043b1753dd8e519fbf387f391f" },
    { "id": "INT0040", "path": "tests/integration/commands/file-link-ownership.int.test.ts", "sha256": "825707989e79b597b4609744fc2f7537057a36405adfb03d1ce157e079012ada" },
    { "id": "INT0041", "path": "tests/integration/commands/file-signed-access-refresh.int.test.ts", "sha256": "3336e8b22e7789cf21b3f5726087c947d570d2e7732549601061d835238105f4" },
    { "id": "INT0042", "path": "tests/integration/commands/file-signed-access.int.test.ts", "sha256": "72575d5bbabaf7fbf723d1eb92bef0686f39235aa213949c6d227445e7db7a78" },
    { "id": "INT0043", "path": "tests/integration/commands/file-upload.int.test.ts", "sha256": "da53739853674e18c710cabb4be5229812aa254118cd1dc21edc10c68d9bb7d5" },
    { "id": "INT0044", "path": "tests/integration/commands/generate-quote-pdf-determinism.int.test.ts", "sha256": "bea95793b687ae1690cf3b2ccfbe3327d8bc421d8a138e6ca189b78bd5f82500" },
    { "id": "INT0045", "path": "tests/integration/commands/generate-quote-pdf-retry-consistency.int.test.ts", "sha256": "290a0d11a570c8510a15566fb9341f54fb38680a54e2aec715ac71201e5726cc" },
    { "id": "INT0046", "path": "tests/integration/commands/generate-quote-pdf-source-of-truth.int.test.ts", "sha256": "61e67f233973a75d7cb9112cb2be48b6fe143827d9fd32e49e5b91cb31e7774a" },
    { "id": "INT0047", "path": "tests/integration/commands/generate-quote-pdf-storage-privacy.int.test.ts", "sha256": "122ed63e8240ad3bb973361eb81fc5cf469ce6b2047df458e7d8a38d145e31d2" },
    { "id": "INT0048", "path": "tests/integration/commands/job-booking-facts.int.test.ts", "sha256": "a31d7003b1afc43b2ce1d0dd69b578047be42ec2d79f4493d49e224bd490a6f2" },
    { "id": "INT0049", "path": "tests/integration/commands/job-members.int.test.ts", "sha256": "ad03f0bd0e4aa37c663663c5d138fcb7cbe81b11f750f707bbec87d82388c94e" },
    { "id": "INT0050", "path": "tests/integration/commands/job-scheduling-consumers.int.test.ts", "sha256": "e9fc5bcd1ed7d21c8179314aa7ea3e6e18e625e88c37cec663fa2f42d292f4ee" },
    { "id": "INT0051", "path": "tests/integration/commands/job-source-of-truth.int.test.ts", "sha256": "80fdb829cb2c2cc2018e1e92a1fea66442204b8db8531d756766242f8ea1ec32" },
    { "id": "INT0052", "path": "tests/integration/commands/job-upgrade.int.test.ts", "sha256": "bd2a7429c294992336214cb5afdd249fbb99d33135de34ea9084631ef7e035d7" },
    { "id": "INT0053", "path": "tests/integration/commands/jobs-depth.int.test.ts", "sha256": "b0a672ec910f3f4bdaed3d2e3d1effef48712aaa9f110a49de053f4dffc1783d" },
    { "id": "INT0054", "path": "tests/integration/commands/mark-quote-version-lost.int.test.ts", "sha256": "68b36ca0ad7f59e2261f84317f1b476997b20fbdab11da025ebbe73228d75641" },
    { "id": "INT0055", "path": "tests/integration/commands/mark-quote-version-sent.int.test.ts", "sha256": "78b41a123d32bfdf37ef087ea262aecd020818c8fb741bb5a15b9a818e0a3bbf" },
    { "id": "INT0056", "path": "tests/integration/commands/non-admin-audit-authority.int.test.ts", "sha256": "7524b5e5095c5a2cbfe20088f6c620bfd77b45d34001fdcdfae3fd25439f5e8a" },
    { "id": "INT0057", "path": "tests/integration/commands/pricing-commands.int.test.ts", "sha256": "3c4aa78d82627048c3aec6bdb541c3c312af70062b1571e49bcb1e7a75d6f85f" },
    { "id": "INT0058", "path": "tests/integration/commands/provision-tenant.int.test.ts", "sha256": "e525287da1061004a08053297607a610750fb1949ecd9478a87a932ead77fe84" },
    { "id": "INT0059", "path": "tests/integration/commands/quote-attachment-carry-forward.int.test.ts", "sha256": "e538030e8e3490cfdba30a3fa8960a557af9ac56e942ac9f34e010cf35568f5d" },
    { "id": "INT0060", "path": "tests/integration/commands/quote-audit-rollback.int.test.ts", "sha256": "d1aa63246c08f3ede4469ce958905c8052bd53920d425926a37a297ef6d86183" },
    { "id": "INT0061", "path": "tests/integration/commands/quote-follow-ups.int.test.ts", "sha256": "100787e39048aace30a8bb046501635887a71eb77b53f2c8c190e6bb969f7ed5" },
    { "id": "INT0062", "path": "tests/integration/commands/quote-initial-mutation-safety.int.test.ts", "sha256": "36438103b9bb354cdc2daa34a92d5cb755e842547fd1aaf50254f618fb2b8242" },
    { "id": "INT0063", "path": "tests/integration/commands/quote-initial-non-admin-audit.int.test.ts", "sha256": "0526d478365d4de5283a2246b4112e1faaa67beaa695f39b198d71ff2f8f2284" },
    { "id": "INT0064", "path": "tests/integration/commands/quote-pdf-validity.int.test.ts", "sha256": "5d5b8bad1ce9a54a373e6eea0b4ca2ad2bd2402c4f01c7243eb9593e43d033c8" },
    { "id": "INT0065", "path": "tests/integration/commands/quote-review-authorization.int.test.ts", "sha256": "0319f1b110afee54161bffae05ccd50157dc88a62ac3b011cc6cb81f1527029f" },
    { "id": "INT0066", "path": "tests/integration/commands/quote-successor-non-admin-audit.int.test.ts", "sha256": "bb3349d740c6fb45749089447e5eb3c9728da0feace069cad0cbcd76b1b937ed" },
    { "id": "INT0067", "path": "tests/integration/commands/quote-version.int.test.ts", "sha256": "7dcdf98b092203747c1a645851ccdab993491d2fbc58f4f90f5ed42010549e9e" },
    { "id": "INT0068", "path": "tests/integration/commands/record-audit-event-search-path.int.test.ts", "sha256": "5632958499584a8bc599aa7f54366e19ac8b9ade3639f514245a257c4d179b30" },
    { "id": "INT0069", "path": "tests/integration/commands/resources-boundaries.int.test.ts", "sha256": "2f653b1dd3c63a5776556307cd7d8764b6ed70df10000e13b9b69a8810e340b9" },
    { "id": "INT0070", "path": "tests/integration/commands/resources.int.test.ts", "sha256": "c5251932005b2755f3aff9ead23aeb7c4d7bc6f0b7e58253a5210c4831051195" },
    { "id": "INT0071", "path": "tests/integration/commands/server-error-vs-no-access.int.test.ts", "sha256": "0e0d92ec5288d8d8677d33078f67e41c6b0b03973234f4ed2ae7bdd71c8be9ee" },
    { "id": "INT0072", "path": "tests/integration/commands/settings-commands.int.test.ts", "sha256": "60b1ae619adb39f8b57b99ead40812f4f55c8bf925b04fdeae20b93a08d08308" },
    { "id": "INT0073", "path": "tests/integration/commands/settings-pricing-operation-contract.int.test.ts", "sha256": "5bcd6031aff41b8d549916d89da195193746377479ef4ea5f6b1020d9ffe4ef9" },
    { "id": "INT0074", "path": "tests/integration/commands/tax-answer-acceptance-job.int.test.ts", "sha256": "9bdf664231777236bdd50dc7169ec7f89a501e96fc84bec7f799c60ef31af08f" },
    { "id": "INT0075", "path": "tests/integration/commands/tax-answer-reconciliation.int.test.ts", "sha256": "216c20a6606d8a5e8e3076a2136165d26166d10dd4660f70b8d0e286dc8b0d91" },
    { "id": "INT0076", "path": "tests/integration/commands/time-reports.int.test.ts", "sha256": "1c26253f57108e60191d0dd617abba86bc69a6df605533bf9b44f5e679c9d6ca" },
    { "id": "INT0077", "path": "tests/integration/commands/update-draft-quote-version.int.test.ts", "sha256": "aac9a249187b691f0684c0bf2b0260d3f97696562c509fb31c08865df3955a24" },
    { "id": "INT0078", "path": "tests/integration/commands/update-job.int.test.ts", "sha256": "5b80e5a07335b86e3368d7fca79e99c8e4cb3de94806ed952769a73cfc488322" },
    { "id": "INT0079", "path": "tests/integration/commands/work-order-files.int.test.ts", "sha256": "262a7ca7521a2daa54bd15ccb255c720d8a9e2db7d5cef4680636bc85f0fe463" },
    { "id": "INT0080", "path": "tests/integration/commands/work-orders.int.test.ts", "sha256": "c960c88769cc7e4d113b1897a9e20dddb06d95c12784d5396dc6c50f165c3af5" },
    { "id": "INT0081", "path": "tests/integration/components/booking-editor.test.ts", "sha256": "2c49a72d38c69336004f1c9d8faa5ebb9bba55d80fe189523f948c1f7d4e3673" },
    { "id": "INT0082", "path": "tests/integration/components/booking-series.test.ts", "sha256": "c5cb92c96f87a4967104984ba3a8688ee6e83b51cb83e482dcc5837f4fe1e6ec" },
    { "id": "INT0083", "path": "tests/integration/components/buyer-vat-number-fact.test.ts", "sha256": "276f8901011026ad3620526645f949599c3e3f0223ece38cc121f5ed4a3d0083" },
    { "id": "INT0084", "path": "tests/integration/components/calendar-feed.test.ts", "sha256": "70775d21c58ae45841ee07384472fbb2ed30729f56b579314fa2952135af5ec9" },
    { "id": "INT0085", "path": "tests/integration/components/conflict-resolver.test.ts", "sha256": "d22908a4471bc58bd815ab0d7287d094a584f122b0fc906f65857d9c91362302" },
    { "id": "INT0086", "path": "tests/integration/components/create-new-version-attachment-selection.test.ts", "sha256": "011217e6fc3a42b3fec9cbf00f0266ec732ac003a41277d86907323754f555d9" },
    { "id": "INT0087", "path": "tests/integration/components/dialog-pending-close-gate.test.ts", "sha256": "220ddee4a63a16d2cd2acfd9f3a80c2c0cc4fc070c1685d843ab80e50e13a377" },
    { "id": "INT0088", "path": "tests/integration/components/follow-up-error-visibility.test.ts", "sha256": "4722e5fdf5d83a5643a44d84c028f8adbbcb2b47f4eea4319e56fb8d6eb6a909" },
    { "id": "INT0089", "path": "tests/integration/components/legacy-draft-recovery.test.ts", "sha256": "c705a9216bffcd5b1c4bb24e6435f37f790074a267a1c5d6611eaee52b8ed037" },
    { "id": "INT0090", "path": "tests/integration/components/tax-settings-fixed-price-authoring.test.ts", "sha256": "9f5dbc11fc59903ca7b2cfc7a3fb0bd5500fe34f9f5f7c7489c6d9050abcc377" },
    { "id": "INT0091", "path": "tests/integration/components/time-reports.test.ts", "sha256": "8625bc3b1de595297428ba454b86d40d22fd34e02ea597c60372542e3c751e28" },
    { "id": "INT0092", "path": "tests/integration/email/email-delivery-activation.atdd.int.test.ts", "sha256": "09220e69bbe5834ea6b6f9e26d7267d8da86753dabcd471d7331cff8dd580bcd" },
    { "id": "INT0093", "path": "tests/integration/email/outbox.atdd.int.test.ts", "sha256": "f072eaa241c9d5764565a3732b3b960a03f290a0db2c1842fda5dbe9db87bbe4" },
    { "id": "INT0094", "path": "tests/integration/email/quote-delivery-attachment.atdd.int.test.ts", "sha256": "ee904b9fb0d113f284222e22e50f663baa04b343a521d0b9305c2cc9a26a678c" },
    { "id": "INT0095", "path": "tests/integration/email/quote-delivery-finalization-failure.int.test.ts", "sha256": "de51e22447bf3ca9ea960058874827a7940cc7c78de6d3b584e91e02c11b13d8" },
    { "id": "INT0096", "path": "tests/integration/email/quote-delivery-recipient-snapshot.int.test.ts", "sha256": "bfb0b8d9c2ff6d3d9a6a6b76d29ca52360994d1510484ed157e9e40f079368c9" },
    { "id": "INT0097", "path": "tests/integration/factories/cleanup-teardown.int.test.ts", "sha256": "fc6960c4f8af55091baa4cddd100224725e1e948c1e829eb1c58a9ac1482d8c1" },
    { "id": "INT0098", "path": "tests/integration/features/booking-read-actions.test.ts", "sha256": "fa3c35cc2170f87900ebfeb83cde6ddb8263da58e37fc1abec16616cd67d207f" },
    { "id": "INT0099", "path": "tests/integration/features/jobs/job-read-mapping.int.test.ts", "sha256": "eabc9b13f32cb75441cd7bd32d45b05728438f6a6ce7f2367789056f9e55ef82" },
    { "id": "INT0100", "path": "tests/integration/features/jobs/job-workspace.int.test.ts", "sha256": "e34e0dc06958fc51438799fa86f84e2e7e95e7b43e70fafd7b55c7767956b9be" },
    { "id": "INT0101", "path": "tests/integration/features/jobs/my-jobs.int.test.ts", "sha256": "6048aae7b53eee1f042789072d045a95dd58b672a48645ff03a75f8e2741004d" },
    { "id": "INT0102", "path": "tests/integration/features/quotes/quote-pipeline-list-filters.int.test.ts", "sha256": "810d61542841d4373d8ad097301fabd04d1d4145f6089b1a54cc100c17a07d42" },
    { "id": "INT0103", "path": "tests/integration/features/quotes/quote-pipeline-non-scope-guard.int.test.ts", "sha256": "88aebedd0e32f25cbe32dcb90f52dc4a8c3d93215e53fe83d588ff2a03179e52" },
    { "id": "INT0104", "path": "tests/integration/fixtures/provisioning-cleanup.int.test.ts", "sha256": "c845a211190d077752eff7d05079b21ff251bc1f39b6bd81361f52c28e49d443" },
    { "id": "INT0105", "path": "tests/integration/jobs/job-runs.int.test.ts", "sha256": "3e9c287cb49f9c077ff7ecb750b50eb652f4ca512ce1844cde7200a847647c28" },
    { "id": "INT0106", "path": "tests/integration/journeys/first-admin-onboarding-lifecycle.int.test.ts", "sha256": "02018f4bf5c65ea7c369ceb4430d91ef747c517a850c8ad362e5629b73f1f3bf" },
    { "id": "INT0107", "path": "tests/integration/notifications/notifications.atdd.int.test.ts", "sha256": "d6036ad34efd7f90bd16cc67fc5fd5f5b7355ba25188c6a36dd7b79e06e93cda" },
    { "id": "INT0108", "path": "tests/integration/notifications/time-report-nudge-producer.int.test.ts", "sha256": "553b220c98ca487e5a0433882201865b6d73894717538eab1795736fe8e61ba9" },
    { "id": "INT0109", "path": "tests/integration/ops/recovery-storage-immutability.int.test.ts", "sha256": "24984ffb2a5e1d7dc28fe8d0f10db22e84a667db0c4a01b02f9d981c77cfbce0" },
    { "id": "INT0110", "path": "tests/integration/perf/auth-rls-baseline.int.test.ts", "sha256": "19637fb81da8524237c0e5336d1d6e0aed0dd1671fecac2073be5d63fd652524" },
    { "id": "INT0111", "path": "tests/integration/read-models/admin-users-current-tenant.test.ts", "sha256": "ddb22955196cc00bc321e74632a189d9f4aa7b7e7cc8f1d03a782ea01a63223b" },
    { "id": "INT0112", "path": "tests/integration/read-models/booking-conflicts.int.test.ts", "sha256": "72edeae7efcb723ba296e5a2c02cf6489536f34ccab4cdbe5bea339858d5ee88" },
    { "id": "INT0113", "path": "tests/integration/read-models/onboarding-authorization-boundaries.int.test.ts", "sha256": "95724c7aec818411633271e1f603d6d31945c473b0005dbd2ebb0a85a0201e72" },
    { "id": "INT0114", "path": "tests/integration/read-models/onboarding-checklist.int.test.ts", "sha256": "b08f7eb43686128c0836d3c3aa5500b2ab5d515d94841db08ff0ce53a6dce287" },
    { "id": "INT0115", "path": "tests/integration/read-models/operator-console.int.test.ts", "sha256": "2ce3d1fdbe7b2ade4b9ec084bc75790da925bef74e80ea3ac858a9fbc406e0d5" },
    { "id": "INT0116", "path": "tests/integration/read-models/time-reports.int.test.ts", "sha256": "18993d3d616350536fb642641e75e4ded1399e73cc62e9bd40f07fc2b74b9278" },
    { "id": "INT0117", "path": "tests/integration/rls/acceptance-tables-migration-reset.int.test.ts", "sha256": "f3b5d81c863157396fa6496e55675fa6ba4128508ea43f2782645b6c9c218e67" },
    { "id": "INT0118", "path": "tests/integration/rls/admin-user-detail-isolation.rls.test.ts", "sha256": "b862414f52aecc8e344639461d98b69b54d6dc3b878897467a4ebd8165e89c57" },
    { "id": "INT0119", "path": "tests/integration/rls/admin-user-management.rls.test.ts", "sha256": "4e8ea586d736235c233825248bfe8a89b74e5ebe0eb8fadec9bf65dcf833b346" },
    { "id": "INT0120", "path": "tests/integration/rls/admin-users-current-tenant-counts.rls.test.ts", "sha256": "d890d88c2da0be065374a58366681dcdec33375c6b3213f0c1295b721bc3e35a" },
    { "id": "INT0121", "path": "tests/integration/rls/anon-path-isolation.rls.test.ts", "sha256": "06eae2ad793cae4fe54790408bf8eb07cec41e7be5e7d142c8cebea6084b9225" },
    { "id": "INT0122", "path": "tests/integration/rls/approved-public-acl-repair.int.test.ts", "sha256": "b1fdc77c035b36bf3858ee36abe3a09f7f551e47f36ad07b2f3769ecf32f045b" },
    { "id": "INT0123", "path": "tests/integration/rls/audit-anon-mutation-enrollment.rls.test.ts", "sha256": "9f9a6e4612de1c6943dd26de439b7b7008bed76f9758ff028d42632ccbd7ecfe" },
    { "id": "INT0124", "path": "tests/integration/rls/booking-series.rls.test.ts", "sha256": "b7cebf2c860419e411cbe6ef563ccbe6c7faccf5e1fcc6091c25cbbe24bec6c0" },
    { "id": "INT0125", "path": "tests/integration/rls/bookings.rls.test.ts", "sha256": "3369f847ac1cac09fc1400a72710cf9447f4d703da868420b303ab2c7c900ed7" },
    { "id": "INT0126", "path": "tests/integration/rls/calc-tables-migration-reset.int.test.ts", "sha256": "de6527596d734124863475bd2d3d9f187c83f6f0fcbb0649b61b1f0d75fc0adb" },
    { "id": "INT0127", "path": "tests/integration/rls/calculation-editor-operation-contract.rls.test.ts", "sha256": "8a109573cb27f0e33803af77abb18ac95ee78be979759f1e8d135e146b366506" },
    { "id": "INT0128", "path": "tests/integration/rls/calendar-feed.rls.test.ts", "sha256": "7f07806e21e1e90b3c6f364347fdec8214d5c7c4e492db6bce80ad91f0473884" },
    { "id": "INT0129", "path": "tests/integration/rls/conflict-resolver.rls.test.ts", "sha256": "c6c3fbb835ca027f2863f97c4f2c312de81989495586bc0ab6ec86a782ad2657" },
    { "id": "INT0130", "path": "tests/integration/rls/crm-tables-migration-reset.int.test.ts", "sha256": "be63795a62fff24b646fdf602a0f3752b18b50233958c1db277eb35a8fa2f98e" },
    { "id": "INT0131", "path": "tests/integration/rls/cross-tenant-isolation.rls.test.ts", "sha256": "842d76b3b79453e923a865ecb2dfbfd77092320609d09e0afba04a0a88a45673" },
    { "id": "INT0132", "path": "tests/integration/rls/dashboard-pipeline.rls.test.ts", "sha256": "442d127994fd3f2083386c97cba1388217750e820a16e29eed29d1695e24f970" },
    { "id": "INT0133", "path": "tests/integration/rls/documents-context.rls.test.ts", "sha256": "56facb30c25b1a7e07b4275bcce03964a3180458b9be21fa9b26acf63b00d5aa" },
    { "id": "INT0134", "path": "tests/integration/rls/documents-filter-archive.rls.test.ts", "sha256": "19e6d80e8d81c03e7d7d4e7e819de5333fbed076a99487a775564d7e4eff828a" },
    { "id": "INT0135", "path": "tests/integration/rls/documents.rls.test.ts", "sha256": "ba12ca27a7568bf76071cfa6cdd5fbedc1d3ccf711aa3b79df519aabf40517ae" },
    { "id": "INT0136", "path": "tests/integration/rls/email-outbox.rls.atdd.int.test.ts", "sha256": "d7d9aef1685ca6f7c5719c5ce2f5bc72398f2d454609757f8859390f98238f7d" },
    { "id": "INT0137", "path": "tests/integration/rls/email-unsubscribe.atdd.rls.test.ts", "sha256": "c988cd6a0d45739667381a665c12488ca4bfdc1775256c7140bad315144d1819" },
    { "id": "INT0138", "path": "tests/integration/rls/epic-12-function-execute-acl.int.test.ts", "sha256": "5e9f4c84e3cf300ad974cf8953b177198d255397a4bb08351256c216ab547a1d" },
    { "id": "INT0139", "path": "tests/integration/rls/factory-isolation.int.test.ts", "sha256": "0748792437526159590c1c1f8e3ccd4164345fc33ad2ce7497a676a56a54d3c7" },
    { "id": "INT0140", "path": "tests/integration/rls/file-index-isolation.rls.test.ts", "sha256": "bdf2d4c76795f41b0ceec0695ddc7a9249ea012652575a169c22b3eb7ceaaddc" },
    { "id": "INT0141", "path": "tests/integration/rls/file-link-lock.rls.test.ts", "sha256": "e323c3c44adcd10d59b6fad3b0956d63a93f64a4d932ff8d0a84dd914f83cb2a" },
    { "id": "INT0142", "path": "tests/integration/rls/file-tables-migration-reset.int.test.ts", "sha256": "0522e688bb4b38a57f1ad3d95e0a573e7de176093056fe75b0348fe6a5100046" },
    { "id": "INT0143", "path": "tests/integration/rls/has-tenant-role.rls.test.ts", "sha256": "adf3912f5d875d2417a081cdd56b79c88fbd03959a171f3e105c5c3421c7f09d" },
    { "id": "INT0144", "path": "tests/integration/rls/helper-semantics.rls.test.ts", "sha256": "546e6a52cfb2a2a960a387827bf23df27f86543fe2e082a1403488f3d0bca2bc" },
    { "id": "INT0145", "path": "tests/integration/rls/job-members.rls.test.ts", "sha256": "006aff45cc5af1d115f4a8e4ef339a886d67ff7839b62f84c271c6bcfaa27ac2" },
    { "id": "INT0146", "path": "tests/integration/rls/job-workspace.rls.test.ts", "sha256": "321bcb4deb72a5aff80924ad6c3b164fb29644590b1a8f5db93f6ca60bdde98e" },
    { "id": "INT0147", "path": "tests/integration/rls/jobs-depth.rls.test.ts", "sha256": "644032d37b3b169591e15aeaad280566c8aa1da7472fa1bbcf55d1a3594ea7b5" },
    { "id": "INT0148", "path": "tests/integration/rls/membership-integrity.int.test.ts", "sha256": "80172656d2ef1eff1a1bf0d9733eb538b859e2ba6b66d8013fc97385866cb838" },
    { "id": "INT0149", "path": "tests/integration/rls/membership-roles.rls.test.ts", "sha256": "e92db7c7fd4362a68812f8debffada3ab719508390345f3846db02442df6a7b1" },
    { "id": "INT0150", "path": "tests/integration/rls/membership-self-grant.rls.test.ts", "sha256": "4eaed5d31fdb0df363247da44894c2111563d79153f231627c3363687e2fa33b" },
    { "id": "INT0151", "path": "tests/integration/rls/migration-reset.int.test.ts", "sha256": "1d16e021f75de5f5005514520956153004faa9558bc0bf168b408d201b3fd993" },
    { "id": "INT0152", "path": "tests/integration/rls/onboarding-checklist.rls.test.ts", "sha256": "643f5d567c5e10c40ed0853e54d002c70ad405e2c0017206b5d943d278021a54" },
    { "id": "INT0153", "path": "tests/integration/rls/onboarding-migration-reset.int.test.ts", "sha256": "40acefceea678042073ccdac534ee60ea0bda4dc56cad6b22cea47034d34f696" },
    { "id": "INT0154", "path": "tests/integration/rls/platform-operators.rls.test.ts", "sha256": "4b83155a4737b04f9b5867f5ac60851962a310e8427b4ae77d1d4a66697783dc" },
    { "id": "INT0155", "path": "tests/integration/rls/pricing-tables-migration-reset.int.test.ts", "sha256": "3a1fb19ed1fbc11293d087bc8f64891b400991e2c8342c68bff98669f7311ee3" },
    { "id": "INT0156", "path": "tests/integration/rls/provisioning-migration-reset.int.test.ts", "sha256": "9beead4ace7b3562cfc9fa693ebd428e618493d8c448554197f83cae929fae84" },
    { "id": "INT0157", "path": "tests/integration/rls/quote-follow-ups-migration-reset.int.test.ts", "sha256": "100b70581826d5064e4b4d916b374ba433d99ac16d8a07bf55c76fbcc709a036" },
    { "id": "INT0158", "path": "tests/integration/rls/quote-follow-ups.rls.test.ts", "sha256": "115850f7d7d5d79552215c4368b0aedaaacfe8c6c0fca74c97f9c36aba0d2d1f" },
    { "id": "INT0159", "path": "tests/integration/rls/quote-lost-reasons-migration-reset.int.test.ts", "sha256": "1198c3d50713c4d3afd37599c4e423160dc07ee3f5957163ade8be80c4de85b7" },
    { "id": "INT0160", "path": "tests/integration/rls/quote-lost-reasons.rls.test.ts", "sha256": "de17f7842a66f770875ddbdb54bb4c5d8683973b2324e1a5f2093022d379c8e5" },
    { "id": "INT0161", "path": "tests/integration/rls/quote-pdf-validity-migration-reset.int.test.ts", "sha256": "16d60aeeb6b7855bac1e9021a50990edf131ccab9bb01ba7fce575bd5d0e58ba" },
    { "id": "INT0162", "path": "tests/integration/rls/quote-pipeline-read-model.rls.test.ts", "sha256": "9e4b7010ac01e853b9db54f09e708f44119e54c1b2238eacdae43f61336e5d8a" },
    { "id": "INT0163", "path": "tests/integration/rls/quote-review-authorization-migration-reset.int.test.ts", "sha256": "82856e5b21517eb97a78d452de4c264f31a705bd11a444f66d56ea7e04b9cf41" },
    { "id": "INT0164", "path": "tests/integration/rls/quote-table-db-hardening.atdd.int.test.ts", "sha256": "8273403325a454ac50c4570e45d4ecab779cf488003582ad43938fee0060d0aa" },
    { "id": "INT0165", "path": "tests/integration/rls/quote-tables-migration-reset.int.test.ts", "sha256": "1d0cbf8d4b1e23ce5cded0ce1670a440d6369014bb2638017a195879d429f73f" },
    { "id": "INT0166", "path": "tests/integration/rls/resources.rls.test.ts", "sha256": "c86c2b07fc59dba55a1c8de7d8481d17e7ea3336a424a825e08ca37dd30aee19" },
    { "id": "INT0167", "path": "tests/integration/rls/rls-inventory-gate.int.test.ts", "sha256": "47db6be2a245ccf5c501849e39335b665cf0bb6d75d8f1033c5dc5704e106805" },
    { "id": "INT0168", "path": "tests/integration/rls/role-aware-phase-a-surface.atdd.int.test.ts", "sha256": "7989468fd6ea61d4ab6c0e90b1a5927bb56c63d67f3777ece028547ca58cd479" },
    { "id": "INT0169", "path": "tests/integration/rls/role-harness.atdd.int.test.ts", "sha256": "86da97ed50983f4c47f4af0d0618ade69c3db7acb1cc1fe4ce8643243a1de689" },
    { "id": "INT0170", "path": "tests/integration/rls/role-storage-grants.int.test.ts", "sha256": "07b00c02ff65d6801bce38c53b4a57343b55d6e2bfb148d53255d12771987301" },
    { "id": "INT0171", "path": "tests/integration/rls/security-definer-search-path.rls.test.ts", "sha256": "ed27a9e33dbada7827a52812a4b003468f71ec4e696f2c0c6d0bcad27f1e3021" },
    { "id": "INT0172", "path": "tests/integration/rls/settings-pricing-operation-contract.rls.test.ts", "sha256": "96082dc1c0ee2954ca6d8d2f2084c966b33bd3826324a87ebb3889ee3a389aa7" },
    { "id": "INT0173", "path": "tests/integration/rls/settings-rls.int.test.ts", "sha256": "d61c7c862e96039ab0fce43da1520680320fab543574d00e831b292dbc223c43" },
    { "id": "INT0174", "path": "tests/integration/rls/storage-object-isolation.rls.test.ts", "sha256": "a28df3483ea525c821a15647b9aaf415266a1d677bcee0090a42fcaff39bc2f8" },
    { "id": "INT0175", "path": "tests/integration/rls/tenant-table-inventory.ts", "sha256": "ea40d3ee5224291c827361eaee197cc59081f8370e1fef185ad97b3c0a4db212" },
    { "id": "INT0176", "path": "tests/integration/rls/time-reports.rls.test.ts", "sha256": "3062d8db2b03cca9043b91001a5ab78f8e7c871d0a78af581afc133e8007fc7c" },
    { "id": "INT0177", "path": "tests/integration/rls/work-orders.rls.test.ts", "sha256": "6ba236856e9f6c296e392af21008c00058c302b8f7249b8ab1da2d8aa5933056" },
    { "id": "INT0178", "path": "tests/integration/scheduling/booking-reassignment-flags.int.test.ts", "sha256": "6e85eb1ac58ec5a48f9eb15c6757c172d3b658720f7a44178eae69df7616713a" },
    { "id": "INT0179", "path": "tests/integration/scheduling/my-day.int.test.ts", "sha256": "a6ce41e5c61102c7e667af61e828db1904dde767315440b0c609d4754d1e0615" },
    { "id": "INT0180", "path": "tests/integration/scheduling/scheduling-read.atdd.int.test.ts", "sha256": "baecff944d83ce7299d6b18ff5029921c202007e1952017b02bdda04cf94b32c" },
    { "id": "INT0181", "path": "tests/integration/server/auth/resolve-tenant-context.int.test.ts", "sha256": "30f0e73704cf559398731ddabdc4020a032390e052d2ea1ad364002f22f8bc35" },
    { "id": "INT0182", "path": "tests/integration/snapshots/source-ownership.int.test.ts", "sha256": "96de3b683981b3aa7257e0293b0ebe2d1b092ef2180d636403076b15fde9738b" }
];
export const INDEX_SHA256 = digest(JSON.stringify(INDEX));
export const REPORT_LEAF = 'integration-runner-closed.json';
export const REPORT_CAP = 16384;
const SELF = fileURLToPath(import.meta.url), SHA = /^[a-f0-9]{64}$/, COMMIT = /^[a-f0-9]{40}$/, SOURCE_ID = /^INT\d{4}$/;
const KINDS = ['Unhandled Rejection', 'Uncaught Exception', 'Unhandled Error', 'Unhandled Reporter Error', 'Unhandled Source Error', 'Typecheck Error', 'Browser Error', 'UNKNOWN'];
const NAMES = ['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'EvalError', 'URIError', 'AggregateError', 'AssertionError', 'OTHER_OR_UNKNOWN'];
const CODES = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ERR_IPC_CHANNEL_CLOSED', 'ERR_WORKER_OUT_OF_MEMORY', 'ERR_WORKER_UNEXPECTED_EXIT', 'UNKNOWN'];
const STATES = ['queued', 'collected', 'running', 'ended', 'unknown'];
export const CONFIG_SHA256 = 'b7295102dee338210605a6b7500e6f839fd7d2273a105dea6541b9ece96eb117';
const own = (x, k) => {
    try {
        const d = Object.getOwnPropertyDescriptor(x, k);
        return d && 'value' in d ? d.value : undefined;
    }
    catch {
        return undefined;
    }
};
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const fields = (x, keys) => {
    if (!object(x))
        return false;
    try {
        const d = Object.getOwnPropertyDescriptors(x);
        return Reflect.ownKeys(d).length === keys.length && keys.every(k => Object.hasOwn(d, k) && 'value' in d[k]);
    }
    catch {
        return false;
    }
};
const integer = (x, max) => Number.isSafeInteger(x) && x >= 0 && x <= max;
const canon = x => typeof x === 'string' && x.length <= 4096 && !/[?#\0]/.test(x) ? x.replaceAll('\\', '/').replace(/\/$/, '') : null;
function digest(x) { return createHash('sha256').update(x).digest('hex'); }
function codeSha() { return digest(readFileSync(SELF)); }
export function sourceAssociation(file, root) {
    const f = canon(file), r = canon(root);
    if (!f || !r)
        return 'UNKNOWN';
    const entry = INDEX.find(x => r + '/' + x.path === f);
    if (!entry)
        return 'UNKNOWN';
    try {
        return digest(readFileSync(join(root, entry.path), 'utf8').replaceAll('\r\n', '\n')) === entry.sha256 ? entry.id : 'UNKNOWN';
    }
    catch {
        return 'UNKNOWN';
    }
}
export function validateIdentity(x) {
    if (!fields(x, ['mode', 'checkoutSha', 'providerHeadSha', 'checkoutRole', 'run', 'attempt', 'job', 'reporterSha256', 'indexSha256', 'invocationSha256']))
        return false;
    if (!['ACTUAL', 'SYNTH'].includes(x.mode) ||
        typeof x.reporterSha256 !== 'string' ||
        !SHA.test(x.reporterSha256) ||
        x.indexSha256 !== INDEX_SHA256 ||
        typeof x.invocationSha256 !== 'string' ||
        !SHA.test(x.invocationSha256))
        return false;
    if (x.mode === 'SYNTH')
        return x.checkoutSha === null && x.providerHeadSha === null && x.checkoutRole === 'SYNTH' && x.run === null && x.attempt === null && x.job === 'synthetic';
    return ['checkoutSha', 'providerHeadSha', 'run', 'attempt'].every(k => typeof x[k] === 'string') &&
        COMMIT.test(x.checkoutSha) &&
        COMMIT.test(x.providerHeadSha) &&
        ['REF_CHECKOUT', 'PR_HEAD_CHECKOUT'].includes(x.checkoutRole) &&
        /^[1-9]\d{0,15}$/.test(x.run) &&
        /^[1-9]\d{0,5}$/.test(x.attempt) &&
        x.job === 'db';
}
function projectError(error, root, states, eligible) {
    let shapeUnknown = !object(error);
    const type = own(error, 'type'), name = own(error, 'name'), code = own(error, 'code'), file = own(error, 'VITEST_TEST_PATH');
    let association = sourceAssociation(file, root);
    if (eligible && !eligible.has(association))
        association = 'UNKNOWN';
    if (association === 'UNKNOWN')
        shapeUnknown = true;
    const row = { kind: KINDS.includes(type) ? type : 'UNKNOWN',
        exception: NAMES.includes(name) ? name : 'OTHER_OR_UNKNOWN',
        code: CODES.includes(code) ? code : 'UNKNOWN',
        association,
        moduleStateAtEnd: STATES.includes(states.get(association)) ? states.get(association) : 'unknown' };
    // message/stack/cause/name-of-test/actual/expected are never inspected.
    return { row, shapeUnknown };
}
export function projectEnd(errors, reason, identity, root, states = new Map(), lifecycle = { initialized: true, started: true, timeout: false }, eligible = null) {
    if (!validateIdentity(identity))
        return null;
    if (identity.mode === 'ACTUAL' && !(eligible instanceof Set))
        eligible = new Set();
    const array = Array.isArray(errors), length = array ? own(errors, 'length') : undefined;
    let shapeUnknown = !array || !integer(length, 1000000);
    const count = shapeUnknown ? 0 : length;
    const rows = [];
    for (let i = 0; i < Math.min(count, 32); i++) {
        const d = Object.getOwnPropertyDescriptor(errors, String(i));
        if (!d || !('value' in d)) {
            shapeUnknown = true;
            continue;
        }
        const item = projectError(d.value, root, states, eligible);
        rows.push(item.row);
        shapeUnknown ||= item.shapeUnknown;
    }
    const report = { schema: 1,
        evidenceClass: 'closed-runner-diagnostic-only',
        acceptance: 0,
        identity: { ...identity },
        lifecycle: { initialized: lifecycle.initialized === true,
            started: lifecycle.started === true,
            runEnd: true,
            timeout: lifecycle.timeout === true,
            reason: ['passed',
                'failed',
                'interrupted'].includes(reason) ? reason : 'unknown' },
        errorsReported: Math.min(count, 1024),
        rows,
        saturated: count > 32 ||
            count > 1024, shapeUnknown, endSnapshotOnly: true };
    return Buffer.byteLength(JSON.stringify(report) + '\n') <= REPORT_CAP ? report : null;
}
export function validateReport(report, expected) {
    if (!fields(report, ['schema', 'evidenceClass', 'acceptance', 'identity', 'lifecycle', 'errorsReported', 'rows', 'saturated', 'shapeUnknown', 'endSnapshotOnly']) ||
        report.schema !== 1 ||
        report.evidenceClass !== 'closed-runner-diagnostic-only' ||
        report.acceptance !== 0 ||
        !validateIdentity(report.identity) ||
        !validateIdentity(expected) ||
        JSON.stringify(report.identity) !== JSON.stringify(expected) ||
        report.endSnapshotOnly !== true)
        return null;
    if (!fields(report.lifecycle, ['initialized', 'started', 'runEnd', 'timeout', 'reason']) ||
        !['initialized', 'started', 'runEnd', 'timeout'].every(k => typeof report.lifecycle[k] === 'boolean') ||
        report.lifecycle.runEnd !== true ||
        !['passed', 'failed', 'interrupted', 'unknown'].includes(report.lifecycle.reason) ||
        !integer(report.errorsReported, 1024) ||
        !Array.isArray(report.rows) ||
        report.rows.length > 32 ||
        typeof report.saturated !== 'boolean' ||
        typeof report.shapeUnknown !== 'boolean')
        return null;
    for (const row of report.rows)
        if (!fields(row, ['kind', 'exception', 'code', 'association', 'moduleStateAtEnd']) ||
            !KINDS.includes(row.kind) ||
            !NAMES.includes(row.exception) ||
            !CODES.includes(row.code) ||
            !(row.association === 'UNKNOWN' ||
                typeof row.association === 'string' &&
                    SOURCE_ID.test(row.association) &&
                    INDEX.some(x => x.id === row.association)) ||
            !STATES.includes(row.moduleStateAtEnd))
            return null;
    if (report.saturated !== (report.errorsReported > 32) ||
        !report.saturated &&
            (!report.shapeUnknown &&
                report.rows.length !== report.errorsReported ||
                report.rows.length > report.errorsReported) ||
        report.rows.some(row => row.association === 'UNKNOWN') &&
            !report.shapeUnknown)
        return null;
    return JSON.parse(JSON.stringify(report));
}
function safeDirectory(directory, mode) {
    if (typeof directory !== 'string' || !/^kopplas-integration-closed-[A-Za-z0-9]+$/.test(basename(directory)))
        return false;
    const s = lstatSync(directory);
    if (!s.isDirectory() || s.isSymbolicLink() || realpathSync(directory) !== directory)
        return false;
    if (mode === 'ACTUAL' && (process.platform !== 'linux' || (s.mode & 0o077) !== 0 || typeof process.getuid !== 'function' || s.uid !== process.getuid()))
        return false;
    return true;
}
export function createReportContext({ mode = 'ACTUAL',
     checkoutSha = null,
     providerHeadSha = null,
     checkoutRole = 'SYNTH',
     run = null,
     attempt = null,
     job = 'synthetic',
     root,
     parentDirectory = tmpdir() }) {
    const nonce = randomBytes(32).toString('hex'), identity = { mode,
        checkoutSha,
        providerHeadSha,
        checkoutRole,
        run,
        attempt,
        job,
        reporterSha256: codeSha(),
        indexSha256: INDEX_SHA256,
        invocationSha256: digest(nonce) };
    if (!validateIdentity(identity))
        return null;
    const directory = mkdtempSync(join(parentDirectory, 'kopplas-integration-closed-'));
    chmodSync(directory, 0o700);
    if (!safeDirectory(directory, mode))
        return null;
    return { directory, identity, root, env: { CALENDAR_FEED_RUNNER_REPORT_BINDING: JSON.stringify({ directory, identity, root }), CALENDAR_FEED_RUNNER_REPORT_NONCE: nonce } };
}
export function readReportContext(context, settled) {
    if (!context || settled !== true)
        return { status: 'UNAVAILABLE', record: null };
    let fd;
    try {
        if (!safeDirectory(context.directory, context.identity.mode))
            throw Error();
        const file = join(context.directory, REPORT_LEAF), s = lstatSync(file);
        if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1 || s.size <= 0 || s.size > REPORT_CAP)
            throw Error();
        fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
        const a = fstatSync(fd);
        if (!a.isFile() || a.dev !== s.dev || a.ino !== s.ino || a.size !== s.size)
            throw Error();
        const bytes = Buffer.alloc(REPORT_CAP + 1);
        let length = 0;
        while (length < bytes.length) {
            const n = readSync(fd, bytes, length, bytes.length - length, null);
            if (n === 0)
                break;
            length += n;
        }
        const actual = bytes.subarray(0, length);
        if (actual.length > REPORT_CAP || actual.length !== a.size)
            throw Error();
        const b = fstatSync(fd);
        if (b.size !== a.size || b.mtimeMs !== a.mtimeMs || b.ino !== a.ino || b.dev !== a.dev)
            throw Error();
        const text = actual.toString('utf8'), parsed = JSON.parse(text);
        if (JSON.stringify(parsed) + '\n' !== text)
            throw Error();
        const record = validateReport(parsed, context.identity);
        if (!record)
            throw Error();
        return { status: 'AVAILABLE_END_SNAPSHOT', record };
    }
    catch {
        return { status: 'UNAVAILABLE', record: null };
    }
    finally {
        if (fd !== undefined)
            closeSync(fd);
    }
}
/** Effective project membership, not inherited glob-array assumptions, owns attribution. */
export function qualifyProjectSources(projects, root) {
    if (!Array.isArray(projects) || projects.length !== 2)
        return null;
    const names = projects.map(p => p.name);
    if (new Set(names).size !== 2 || !names.includes('integration-parallel') || !names.includes('integration-audit-ddl'))
        return null;
    if (digest(readFileSync(join(root, 'vitest.config.ts'), 'utf8').replaceAll('\r\n', '\n')) !== CONFIG_SHA256)
        return null;
    const mapping = new Map();
    for (const source of INDEX) {
        const candidates = [];
        for (const project of projects) {
            if (typeof project.matchesTestGlob !== 'function')
                return null;
            const matched = project.matchesTestGlob(join(root, source.path));
            if (typeof matched !== 'boolean')
                return null;
            if (matched)
                candidates.push(project.name);
        }
        if (candidates.length > 1)
            return null;
        if (candidates.length === 1)
            mapping.set(source.id, candidates[0]);
    }
    return mapping;
}
export default class ClosedIntegrationErrorsReporter {
    constructor() {
        this.binding = null;
        this.identity = null;
        this.states = new Map();
        this.initialized = false;
        this.started = false;
        this.timeout = false;
        this.ended = false;
        this.initCalled = false;
        this.eligible = null;
        this.modules = new Map();
        this.ambiguous = new Set();
    }
    onInit(ctx) {
        if (this.initCalled) {
            this.binding = null;
            return;
        }
        this.initCalled = true;
        try {
            const binding = JSON.parse(process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING ?? ''), nonce = process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;
            if (!fields(binding, ['directory', 'identity', 'root']) ||
                !validateIdentity(binding.identity) ||
                typeof nonce !== 'string' ||
                !/^[a-f0-9]{64}$/.test(nonce) ||
                digest(nonce) !== binding.identity.invocationSha256 ||
                binding.identity.reporterSha256 !== codeSha() ||
                !safeDirectory(binding.directory, binding.identity.mode))
                return;
            if (binding.identity.mode === 'ACTUAL') {
                this.eligible = qualifyProjectSources(ctx?.projects, binding.root);
                if (!this.eligible)
                    return;
            }
            this.binding = binding;
            this.identity = binding.identity;
            this.initialized = true;
        }
        catch { /* Parent reports unavailable; no native error is caught or suppressed. */ }
    }
    onTestRunStart() {
        this.started = true;
    }
    note(module, state) {
        try {
            const id = sourceAssociation(module.moduleId, this.binding?.root);
            if (id === 'UNKNOWN')
                return;
            const project = module.project?.name;
            const previous = this.modules.get(id);
            if (!['integration-parallel', 'integration-audit-ddl'].includes(project) ||
                previous && previous !== project || this.eligible && this.eligible.get(id) !== project) {
                this.ambiguous.add(id);
                this.states.delete(id);
                return;
            }
            if (this.modules.size < 512)
                this.modules.set(id, project);
            if (!this.ambiguous.has(id) && this.states.size < 512)
                this.states.set(id, state);
        }
        catch { /* Unknown association. */ }
    }
    onTestModuleQueued(m) {
        this.note(m, 'queued');
    }
    onTestModuleCollected(m) {
        this.note(m, 'collected');
    }
    onTestModuleStart(m) {
        this.note(m, 'running');
    }
    onTestModuleEnd(m) {
        this.note(m, 'ended');
    }
    onProcessTimeout() {
        this.timeout = true;
    }
    onTestRunEnd(modules, errors, reason) {
        if (this.ended || !this.binding)
            return;
        this.ended = true;
        let fd;
        try {
            const report = projectEnd(errors,
                 reason,
                 this.identity,
                 this.binding.root,
                 this.states,
                 this,
                 new Set([...this.eligible?.keys() ?? INDEX.map(x => x.id)].filter(id => !this.ambiguous.has(id))));
            if (!report)
                return;
            fd = openSync(join(this.binding.directory, REPORT_LEAF), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
            writeSync(fd, JSON.stringify(report) + '\n');
            fsyncSync(fd);
        }
        catch { /* Strict parent read reports unavailable, never success from partial output. */ }
        finally {
            if (fd !== undefined)
                closeSync(fd);
        }
    }
}
