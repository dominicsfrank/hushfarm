# Hushfarm: Rencana Menang Season 5

Dokumen kerja supaya langkah yang paling menaikkan peluang menang tidak terlupa. Dibuat 24 November 2026. Centang setiap langkah begitu selesai, dan perbarui tanggalnya.

---

## 0. Konteks singkat

| Hal | Isi |
|---|---|
| Lomba | Zama Developer Program, Mainnet Season 5: **Confidential Gaming** (satu track) |
| Deadline | **14 Desember 2026, 23:59 AOE** (= 15 Desember 18:59 WIB). Target internal submit: **11–12 Desember** |
| Hadiah | Juara 1: **2.500 cUSDT** · Juara 2: **1.500 cUSDT** · Juara 3: **1.000 cUSDT** |
| Wajib dikumpulkan | Kontrak + frontend (repo publik) · demo live di website · deploy di **Sepolia** · video pitch 3 menit oleh orang sungguhan (**tanpa video/suara AI**) · thread atau artikel di X |
| Kriteria resmi | Gameplay & UX · Confidentiality design · Fairness · Functionality · Demo quality · Code quality · *"how meaningfully confidentiality shapes the game"* |
| Kalimat kunci Zama | *"FHE working is the entry ticket, not the goal: we are looking for games that are fun."* |

**Siapa yang kemungkinan menilai** (perkiraan, juri tidak diumumkan):
- **Community Lead Zama** (latar hackathon, aktif di X). Menilai banyak proyek dengan cepat: 30 detik pertama video dan halaman pertama README sangat menentukan.
- **Engineer DevRel Zama.** Mereka membaca kontrak, menjalankan tes, dan mencoba di Sepolia.
- Selera yang terlihat: *"The user doesn't even need to know that it's encrypted."* Mereka ingin **enkripsi yang tidak terasa**.

**Pola pitch yang menang (tiga ketukan):** kebocoran struktural di chain publik → satu keputusan desain yang tajam → sudah jalan hari ini.

**Kalimat inti Hushfarm:**
> **"Everyone sees the sprouts. Nobody knows what grows."**
> Di chain biasa, game bertani dengan gertakan langsung mati: siapa pun bisa membaca bedeng dan jebakanmu, jadi mencuri jadi pasti berhasil dan menyembunyikan Golden Seed jadi mustahil. Di Hushfarm, isi setiap bedeng, setiap jebakan, hasil setiap serangan, dan isi dompetmu adalah ciphertext. Tetangga melihat **bahwa** kamu menanam, tidak pernah **apa**.

**Kenapa ini kuat untuk kriteria "how meaningfully confidentiality shapes the game":** tanpa FHE tidak ada game. Gertakan (decoy), jebakan tersembunyi, serangan malam, Golden Seed yang disembunyikan, dan lelang tanah tertutup semuanya bergantung pada rahasia yang tetap rahasia.

**Yang sudah ada per 24 November** (branch `feat/onchain-integration`):
- Game 3D lengkap: loop harian, musim 7 hari, festival, leveling Lv1–Lv5, kavling, traktor, karyawan, co-op, cutscene, musik.
- `contracts/HushfarmGame.sol` dengan **17 tes** di mock FHEVM. HCU terberat 1,7M dari batas 20M.
- Relayer SDK di browser, burner wallet, sponsor `/api/fund`, dan mode Practice tanpa wallet.
- Belum: deploy Sepolia (wallet deploy baru belum diisi ETH), demo live, video, dan dokumentasi untuk juri.

---

## 1. Live di Sepolia secepatnya

**Target: 28 November.** Setelah itu terus dipoles sampai deadline.

**Kenapa:** juri menilai produk yang jalan, bukan rencana. Pesaing biasanya sudah live di minggu pertama.

**Yang harus dikerjakan:**
- [ ] Isi wallet deploy `0x8742135D2D14190fE1801FD2245c1b9A60a824b8` dengan ±0,05 ETH Sepolia.
- [ ] `npx hardhat deploy --network sepolia`, lalu `node scripts/export-frontend.cjs`.
- [ ] Jalankan `test/HushfarmGameSepolia.ts`: satu musim penuh di Sepolia, catat semua hash transaksinya.
- [ ] Verifikasi kontrak di Etherscan atau Sourcify.
- [ ] Demo live di Vercel: header COOP/COEP, `SPONSOR_KEY` sebagai environment variable, dan cek bahwa file Relayer SDK (`public/*.wasm`) ikut ter-deploy.
- [ ] Merge `feat/onchain-integration` ke `main` setelah satu musim onchain lolos dari browser bersih (mode incognito).

**Selesai kalau:** orang lain, dari laptop lain, bisa memainkan satu musim penuh di Sepolia sampai festival terverifikasi.

---

## 2. Main tanpa ribet wallet

**Kenapa:** menjawab langsung *"make encrypted state feel simple"*. Juri tidak perlu memasang MetaMask atau mencari faucet.

**Yang harus dikerjakan:**
- [x] Tombol **Play onchain**: burner wallet dibuat di browser dan disimpan di localStorage.
- [x] Sponsor `/api/fund` yang mengisi gas burner, dengan batas per IP dan saldo minimum.
- [x] Izin dekripsi (EIP-712) cukup sekali per sesi, otomatis dengan burner.
- [x] **Practice** tetap jalan tanpa wallet dan tanpa transaksi.
- [ ] Tombol **"Use my wallet"** untuk pemain yang ingin memakai wallet sendiri (fungsi `connectWallet()` sudah ada).
- [ ] Pertimbangkan **`HushfarmFaucet.sol`**: dana dan aturan pengisian (sekali per alamat per hari) ada di kontrak, sedangkan server hanya memicu `drip()`. Lebih transparan dan aman kalau key server bocor.
- [ ] Indikator saldo gas di panel onchain, dan pengisian ulang otomatis kalau hampir habis.

**Selesai kalau:** dari browser incognito, klik Play onchain langsung masuk game dan bisa menyelesaikan satu musim tanpa memasang apa pun.

---

## 3. Jujur soal apa yang benar-benar onchain

**Kenapa:** juri engineer akan membaca kontrak. Klaim di UI yang ternyata masih simulasi akan menurunkan nilai Confidentiality design dan Fairness.

**Yang harus dikerjakan:**
- [ ] **Harga pasar "from the encrypted total supply"**: sekarang masih simulasi. Pilih salah satu:
  - Implementasikan: total suplai per tanaman sebagai `euint32` yang dijumlahkan saat panen, lalu hanya agregatnya yang dibuka setiap malam (`makePubliclyDecryptable`). Ini fitur FHE yang sangat kuat dan cocok dengan cerita game.
  - Atau ubah teksnya di mode onchain supaya tidak mengklaim hal yang tidak terjadi.
- [ ] **Lelang tanah Lv5** di dalam game memakai kontrak (`openAuction`, `bid`, `closeAuction`, `settleAuction`, `refund` sudah ada dan teruji), bukan versi lokal.
- [ ] Bedeng di kavling tambahan (index 16–51) masih lokal. Tulis di keterbatasan, atau perluas kontrak kalau waktunya cukup.
- [ ] Penugasan karyawan terenkripsi: tulis jujur sebagai roadmap kalau tidak sempat.
- [ ] Tetangga adalah NPC yang bedengnya disegel `FHE.randEuint8`. Jelaskan ini sebagai desain (adil, tidak ada yang bisa mengintip), bukan kekurangan.

**Selesai kalau:** setiap klaim FHE di UI dan README bisa ditunjukkan di kontrak dan tes.

---

## 4. Enkripsi yang tidak terasa

**Kenapa:** pesan yang sedang didorong Zama: *"The user doesn't even need to know that it's encrypted."* Panel onchain kita sekarang masih penuh nama fungsi.

**Yang harus dikerjakan:**
- [ ] Ganti teks di panel onchain dengan bahasa game:
  - `plant(3, encCrop)` → "Sowing in secret…"
  - `raid(1, 5)` → "Sneaking onto Farmer Max's field…"
  - `endDay()` → "The night passes… did anyone come?"
  - `finalize(cleartexts, proof)` → "The festival opens every secret for everyone to check"
- [ ] Tombol **ⓘ How it works** yang menampilkan detail teknis untuk juri engineer: fungsi kontrak, operasi FHE, dan hash transaksi.
- [ ] Panel **"What your neighbours can see / What stays secret"**:
  - Terlihat: ada sprout di bedeng mana, kapan kamu bertransaksi, bedeng mana yang didatangi pencuri.
  - Rahasia: jenis tanaman, jebakan, Golden Seed, hasil serangan, isi dompet, tawaran lelang.
- [ ] Halaman **Verify season** setelah festival: tampilkan nilai yang didekripsi KMS, hash `finalize`, dan cocokkan dengan papan lokal.

**Selesai kalau:** pemain biasa bisa menyelesaikan satu musim tanpa menemui satu pun istilah kriptografi di layar utama.

---

## 5. Tahan banting

**Kenapa:** satu kali juri macet bisa menjatuhkan nilai Functionality.

**Yang harus dikerjakan:**
- [x] Retry untuk simulasi transaksi yang ditolak RPC yang tertinggal, dan untuk dekripsi saat ACL belum sampai di relayer.
- [x] Musim yang setengah jalan dipulihkan saat game dibuka lagi (bedeng didekripsi ulang untuk pemain).
- [ ] Pesan bertema game saat relayer lambat atau membalas 503: "The village is busy… still working (about 20 s)".
- [ ] **Keeper** (GitHub Actions cron) yang memanggil `finalize()` untuk festival yang tertunda.
- [ ] Error kontrak (`WrongPhase`, `BedTaken`, `AlreadyRaided`…) dipetakan ke pesan bahasa biasa.
- [ ] Sinkronisasi hari: kalau hari di kontrak dan di game berbeda, ikuti kontrak.
- [ ] Skrip e2e Sepolia dijalankan **setiap hari** sampai deadline.

**Selesai kalau:** skrip e2e lolos 5 hari berturut-turut, dan musim yang sengaja diputus di tengah bisa dilanjutkan.

---

## 6. Dokumentasi untuk juri

**Kenapa:** juri engineer membuka repo sebelum atau sesudah mencoba game.

**Yang harus dikerjakan:**
- [ ] `README.md`, urutannya:
  1. Link **Play now** dan **video** di paling atas, plus GIF singkat (raid malam, lalu festival reveal).
  2. Kalimat inti dan kebocoran struktural dalam 2–3 kalimat.
  3. Cara bermain dalam 5 baris.
  4. Tabel **apa yang dienkripsi** dan **apa yang sengaja publik (dan kenapa)**.
  5. Diagram alur (Mermaid): browser → kontrak → coprocessor → relayer → finalize.
  6. Alamat kontrak Sepolia dan contoh hash transaksi.
  7. Cara menjalankan lokal dan cara menjalankan tes.
- [ ] `docs/CONFIDENTIALITY.md`: setiap rahasia, siapa yang boleh membacanya, dan kapan dibuka.
- [ ] `docs/LEAKAGE.md`: kebocoran yang disengaja, misalnya sprout publik, bedeng yang didatangi pencuri, dan waktu transaksi.
- [ ] `docs/FAIRNESS.md`: randomness onchain (`randEuint8(4)`, pangkat 2, tidak bias), pencuri malam (`prevrandao`, dan kenapa itu cukup), serta cara memverifikasi satu musim.
- [ ] `docs/RUBRIC.md`: setiap kriteria juri dipetakan ke file kode, tes, dan hash transaksi.
- [ ] Known limitations yang jujur (lihat langkah 3).
- [ ] Badge CI, jumlah tes, dan coverage kontrak (target ≥90%).
- [ ] Credits dan lisensi aset (BlockImagine, ZaddyFi, Felix Strefter, musik Sirental, SFX Bramble & Byte), ditautkan dari README.

**Selesai kalau:** juri bisa memahami proyek dan memverifikasi satu musim hanya dari README dan link di dalamnya.

---

## 7. Video pitch 3 menit yang kuat

**Kenapa:** kriteria Demo quality, dan aturan wajib "real-person pitch only".

**Aturan keras:**
- Suara dan wajahmu sendiri. Tidak ada suara atau video AI.
- Pakai **⚡ Fast Season** supaya level up dan festival masuk dalam durasi video.

**Struktur:**

| Waktu | Isi |
|---|---|
| 0:00–0:15 | Wajah di kamera: "On a public blockchain, your neighbours could read every field you planted." Tunjukkan data yang terbaca di block explorer. |
| 0:15–0:35 | "Hushfarm keeps every field encrypted." Kalimat inti: *everyone sees the sprouts, nobody knows what grows.* |
| 0:35–1:30 | Play onchain tanpa wallet → menanam Golden Seed → memasang decoy dan guard dog → panel onchain berjalan. |
| 1:30–2:10 | Malam: menyerang bedeng tetangga (hasil hanya kamu yang tahu), laporan pencuri pagi hari, membeli tanah dengan dompet terenkripsi. |
| 2:10–2:40 | Festival: semua rahasia dibuka, `finalize` memeriksa tanda tangan KMS, lalu halaman Verify. |
| 2:40–3:00 | Tes, CI, link Play now, repo, dan ajakan mencoba. |

**Yang harus dikerjakan:**
- [ ] Naskah selesai paling lambat **6 Desember**.
- [ ] Rekam 1080p dengan mikrofon yang layak.
- [ ] Potong waktu tunggu dekripsi, tapi katakan jujur "this takes about 20 seconds on Sepolia".
- [ ] Video selesai paling lambat **10 Desember**.

---

## 8. Publikasi di X (setelah ide dibuka)

**Kenapa:** thread X wajib untuk submission, dan proyek yang terlihat konsisten dikerjakan lebih diingat.

**Catatan kerahasiaan:** ide Hushfarm sengaja **tidak dipublikasikan** sebelum submit. Repo tetap private dan profil GitHub belum menampilkan Hushfarm. Jadi kita tidak build in public setiap minggu.

**Yang harus dikerjakan:**
- [ ] Ajukan pertanyaan teknis di forum komunitas Zama tanpa membuka mekanik game, supaya nama kita sudah dikenal tim.
- [ ] Buka repo menjadi publik tepat saat submit (11–12 Desember).
- [ ] **Thread submission resmi (wajib)**, sekitar 6 post: GIF hook → masalah struktural → mekanik tajam (gertakan dan jebakan tersembunyi) → apa yang dienkripsi (gambar tabel) → cara verifikasi → link Play now, repo, dan video. Tag @zama dan #ZamaDeveloperProgram.
- [ ] Setelah publik, pasang profil GitHub pixel-art yang sudah disiapkan (folder lokal `dominicsfrank`), lengkap dengan kartu Hushfarm.

---

## 9. Playtest dengan 5–10 orang

**Kenapa:** cara paling murah menaikkan nilai "fun" dan menemukan bagian yang membingungkan.

**Yang harus dikerjakan:**
- [ ] Putaran 1 (sekitar 1 Desember): 5–10 orang, termasuk yang bukan orang crypto. Amati tanpa membantu. Mereka cukup diberi link, tanpa membagikan repo.
- [ ] Catat: di mana mereka bingung, berapa lama satu hari terasa, apakah mereka paham kenapa jebakan dan decoy bekerja, dan apakah mereka ingin main musim berikutnya.
- [ ] Perbaiki **10 masalah teratas**.
- [ ] Putaran 2 (sekitar 7 Desember), lalu perbaiki lagi.
- [ ] Target: orang baru paham inti game dalam ≤3 menit dan menyelesaikan satu musim Fast Season.

---

## 10. Roadmap dan model bisnis di pitch

**Kenapa:** menunjukkan bahwa game ini bisa hidup setelah lomba, tanpa mengorbankan inti permainan.

- [ ] Satu slide atau satu bagian README: sponsor festival dan papan pengumuman desa, kosmetik musiman (outfit, cat rumah, kendaraan) dengan cUSDT, Season Pass kosmetik, dan Lembah Privat untuk komunitas.
- [ ] Prediction market festival dengan taruhan terenkripsi: tulis sebagai riset **testnet saja**, dengan catatan hukum (taruhan uang sungguhan dilarang di Indonesia).
- [ ] Prinsip yang ditulis jelas: **menang tidak bisa dibeli**. Gold (cGOLD) untuk game, cUSDT hanya untuk hadiah dan kosmetik.

---

## Jadwal ringkas

| Tanggal | Target |
|---|---|
| 24–28 Nov | Isi wallet deploy, deploy Sepolia, e2e satu musim, demo live di Vercel |
| 29 Nov – 2 Des | Langkah 3: harga dari suplai terenkripsi, lelang onchain. Tombol "Use my wallet", sinkron hari, pesan error bertema game |
| 1 Des | Playtest putaran 1 |
| 2–5 Des | Enkripsi yang tidak terasa (langkah 4), halaman Verify, keeper, dokumentasi lengkap, CI |
| 6 Des | Naskah video |
| 7 Des | Playtest putaran 2 |
| 8–10 Des | Rekam dan edit video, perbaikan dari playtest |
| 11 Des | Repo publik, thread X, **submit** |
| 12 Des | Cadangan submit |
| 13–14 Des | Buffer saja, tidak ada fitur baru |

---

## Jangan dilakukan

- Menambah fitur gameplay besar baru setelah 2 Desember. Fokus pada onchain, kejelasan, dan polish.
- Memakai suara atau video AI di video pitch.
- Membiarkan istilah kriptografi di layar utama.
- Mengklaim sesuatu "encrypted" di UI yang sebenarnya masih simulasi.
- Membuka repo atau ide ke publik sebelum hari submit.
- Memakai `PRIVATE_KEY` global untuk deploy. Hushfarm memakai `HUSHFARM_PRIVATE_KEY`.
- Submit di hari terakhir tanpa buffer.
