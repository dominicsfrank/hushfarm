# Rencana Leveling Hushfarm

Catatan rencana progres pemain, supaya tidak lupa. Disusun 19 November 2026. Deadline Zama Developer Program Season 5: **14 Desember 2026**.

> **Kondisi saat ini:** semua logika "onchain" masih simulasi di frontend (`frontend/src/game/store.ts`). Belum ada satu pun kontrak FHEVM yang ditulis.

---

## 1. Masalah yang mau diselesaikan

Sekarang, setelah festival hari ke-7 **semuanya di-reset**. Emas kembali ke 300, ditambah 25% dari hasil musim lalu. Akibatnya tidak ada progres yang dibawa, jadi tidak ada alasan untuk terus bermain.

## 2. Prinsip

- Festival menutup **musim**, bukan game.
- Setiap level membuka **satu sistem besar yang terasa**, bukan sekadar angka.
- Menang-kalah **tidak bisa dibeli**. Gold (nanti cGOLD) adalah satu-satunya mata uang di dalam permainan, dan cUSDT hanya untuk hadiah dan kosmetik.
- Setiap fitur baru punya **unsur FHE** yang jelas, karena bagian onchain inilah yang dinilai Zama.
- Juri cuma main sekitar 15–30 menit, jadi **dua level harus sudah terbuka di musim pertama**.

## 3. Hitungan waktu

| | Nilai |
|---|---|
| 1 menit dalam game | 0,4 detik (`MINUTE_MS = 400`) |
| 1 hari (06:00 sampai 24:00) | ± 7 menit nyata |
| 1 musim (7 hari) | ± 30–50 menit nyata |
| **Musim Cepat** (opsi menu untuk juri) | 1 hari = 2 menit, sehingga Lv2–Lv3 dan satu festival penuh bisa dilihat dalam ± 15 menit |

## 4. Tangga level (5 level)

| Level | Nama | Target tercapai (main normal) | XP total | Sistem baru | Unsur FHE |
|---|---|---|---|---|---|
| **1** | Homestead | Awal | 0 | Bedeng 4×4, sumur dan penyiram, 3 sapi (kondisi sekarang) | Isi bedeng terenkripsi (`euint8`) |
| **2** | Land Deed | Hari 2–3 musim 1 | 100 | **Beli kavling kosong** di sebelah farm: 3 kavling (timur, utara, sudut kebun apel), masing-masing +16 bedeng. Tanah baru masih liar (rumput dan batu). | `FHE.ge(saldo, harga)` lalu `FHE.select`, jadi saldo dicek tanpa dibuka |
| **3** | Tractor | Festival musim 1 | 300 | **Membajak dengan traktor.** Tanah liar harus dibajak dulu sebelum ditanami. Pemain mengemudikan traktor baris demi baris; barisan rapi memberi bonus panen, yang berantakan mengurangi hasil. | Bonus panen `euint8` dijumlahkan ke hasil secara terenkripsi |
| **4** | Farmhands | Pertengahan musim 2 | 700 | **Rekrut karyawan** dengan gaji harian. Mereka menyiram dan memanen bedeng yang ditugaskan. **Menebar benih tetap tugas pemain**, karena isi bedeng adalah rahasianya. | Penugasan karyawan terenkripsi, jadi pencuri tidak bisa menebak bedeng penting dari gerak-gerik karyawan |
| **5** | Co-op | Festival musim 2 | 1200 | **Lelang tanah tertutup** antar-tetangga dan **kontrak pasar** (contoh: "kirim 20 labu dalam 3 hari") | Tawaran `euint64`, pemenang lewat `FHE.max` / `FHE.gt`; hanya pemenang yang dibuka |

### Sumber XP (perkiraan awal, perlu diseimbangkan)

| Aktivitas | XP |
|---|---|
| Panen 1 tanaman | +10 |
| 1 botol susu | +8 |
| Jebakan berhasil mengusir pencuri | +25 |
| Peringkat festival | +50 sampai +150 |
| Target musim tercapai | (ditentukan nanti) |

## 5. Ritme 7 hari dalam satu musim

Supaya tiap minggu tidak terasa sama, tiap hari punya momen sendiri:

| Hari | Momen |
|---|---|
| **1** | Musim baru. Walikota memasang **papan target musim** (3 tugas, misalnya "kirim 15 wortel", "perah 10 susu"). Toko menjual akta tanah. |
| **2–3** | Tanam dan rawat. Malamnya mulai ada pencurian. |
| **4** | **Hari Pasar**: satu tanaman harganya melonjak, dihitung dari total suplai terenkripsi. |
| **5** | **Pedagang keliling** menjual alat langka (misalnya penyiram besar). |
| **6** | **Lelang tanah tertutup** (Lv5); hasil dibuka besok pagi. |
| **7** | **Festival**: semua rahasia didekripsi publik, peringkat diumumkan, bonus XP, hadiah **1.000 cUSDT** untuk juara. |
| **Setiap malam** | **Gerobak tengah malam** mengambil isi Shipping Bin. |

## 6. Gerobak tengah malam

Saat pemain tidur, muncul animasi singkat sebelum Gazette pagi:

1. Seorang pedagang datang membawa **gerobak kuda** di bawah lentera.
2. Ia memindahkan isi Shipping Bin ke gerobak, lalu pergi.
3. Paginya, Gazette menampilkan hasil penjualan.

- Animasi hanya muncul kalau bin berisi, dan bisa di-skip.
- Unsur FHE: nilai penjualan per pemain tetap rahasia dan ditambahkan ke saldo cGOLD secara terenkripsi. Harga pasar besok dihitung dari **total** suplai terenkripsi; hanya agregatnya yang didekripsi.

## 7. Upgrade per sistem (dibeli dengan Gold)

Selain level farm, setiap sistem punya tingkat sendiri, jadi setelah Lv5 masih ada yang dikejar:

| Sistem | Tingkat | Harga (perkiraan) |
|---|---|---|
| Tanah | Kavling 1 → 2 → 3 | 🪙1.500 / 🪙2.500 / 🪙4.000 |
| Traktor | Sewa per hari → beli → bajak 2 baris sekaligus | Sewa 🪙80/hari, beli 🪙2.000 |
| Karyawan | 1 → 2 → 3 orang; yang berpengalaman lebih jarang lupa menyiram | Gaji 🪙40/hari |
| Kandang | 3 → 5 sapi, ditambah ayam (telur) | — |
| Rumah | Gudang dan tas lebih besar, dapur | 🪙3.000 |
| Pembeli tengah malam | Gerobak biasa → pedagang kota (harga +15%) | — |

**Endgame (musim 3 dan seterusnya):** target musim makin berat, lelang makin ramai, dan **pita festival** (prestise) tampil di papan desa.

## 8. Perubahan pada flow game

### Akhir musim tidak lagi menghapus semuanya

| Tetap dibawa | Di-reset |
|---|---|
| Level dan XP, emas (cGOLD), kavling, traktor, karyawan, hewan, cUSDT | Isi bedeng, Golden Seed kembali 1, papan target musim |

Peringkat festival dihitung dari **keuntungan musim ini**, bukan total kekayaan. Kalau tidak, pemain yang sudah kaya akan selalu menang.

### Alur satu hari yang baru

```
PAGI   Gazette + XP semalam + level up (kalau ada)
       Hari 1: papan target | Hari 4: Hari Pasar | Hari 5: pedagang keliling
SIANG  Tanam / siram / panen / perah (sama seperti sekarang)
       + beli akta tanah (Lv2), bajak dengan traktor (Lv3), tugaskan karyawan (Lv4)
SENJA  Jebakan (sama) · Hari 6: kirim tawaran lelang tanah (Lv5)
MALAM  Mencuri 1x (sama) → tidur
       → animasi gerobak tengah malam (hanya jika bin berisi, bisa di-skip)
SEMALAM  + hasil kerja karyawan dan potongan gaji, XP hari itu, progres target
```

### Festival menjadi "rapor musim"

Isinya peringkat, target yang tercapai, bonus XP, level up, dan hadiah 1.000 cUSDT untuk juara.

### Tambahan di layar

- **Kartu status:** lencana level dan bar XP.
- **Panel aksi:** fitur yang belum terbuka tampil dengan gembok "Lv3".
- **Popup level up:** menampilkan fitur yang baru terbuka.
- **Papan target musim** di alun-alun.
- **Kavling liar** di sebelah farm dengan plang "For Sale".
- **"Musim Cepat"** di menu utama.

### Perubahan kode

- `frontend/src/game/store.ts`: state dipisah jadi dua, yaitu yang di-reset per musim dan yang permanen (level, tanah, karyawan). `overnight()` ditambah karyawan, XP, dan target. `newSeason()` tidak lagi menghapus semuanya.
- Komponen baru: lencana level dan XP, popup level up, papan target, cutscene gerobak, mode bajak, karyawan, kavling.
- Nantinya state permanen inilah yang dipindah ke onchain (cGOLD, NFT kavling, penugasan karyawan terenkripsi).

## 9. Mata uang

| Mata uang | Fungsi | Dari mana |
|---|---|---|
| **Gold** (nanti **cGOLD**, token rahasia ERC-7984) | Semua pembelian di dalam game: benih, jebakan, kavling, traktor, karyawan, rumah | Jual panen, susu, hasil curian |
| **cUSDT** | Hadiah festival dan barang kosmetik di cUSDT shop | Juara festival (1.000 cUSDT), faucet Sepolia untuk demo |

## 10. Unsur FHEVM per fitur

| Fitur | Yang dienkripsi | Operasi FHE |
|---|---|---|
| Isi bedeng | Jenis tanaman, jebakan, Golden Seed | `euint8` per bedeng; serangan dihitung dengan `FHE.eq` / `FHE.select` |
| Uang | Saldo emas sebagai **cGOLD (ERC-7984)** | Transfer terenkripsi |
| Beli tanah | Kecukupan saldo | `FHE.ge(saldo, harga)` lalu `FHE.select` |
| Lelang tanah (Lv5) | Tawaran | `euint64`, pemenang lewat `FHE.max` / `FHE.gt` |
| Karyawan | Bedeng yang dijaga | Penugasan terenkripsi |
| Traktor | Bonus kualitas bajakan | `euint8` dijumlahkan ke hasil |
| Penjualan tengah malam | Nilai penjualan per pemain | Ditambah ke cGOLD terenkripsi; hanya total suplai yang didekripsi |
| Susu | Kualitas susu | `euint8`, dijual seperti tanaman |
| Festival | Semua rahasia musim itu | Dekripsi publik di akhir musim, termasuk hadiah cUSDT |
| cUSDT shop | Nominal setiap pembelian dan kiriman ke orang tua | Transfer rahasia cUSDT (ERC-7984) |

### Rencana kontrak

| Kontrak | Isi |
|---|---|
| `HushfarmGame.sol` | Musim, bedeng terenkripsi, serangan, festival |
| `HushLand.sol` | NFT kavling dan lelang tertutup |
| `cGOLD` | Token emas rahasia (ERC-7984) |
| `HushWorkers.sol` | Penugasan karyawan terenkripsi |

Semua dihubungkan dari frontend lewat **Relayer SDK**, lalu di-deploy ke **Sepolia**.

## 11. Jadwal sampai 14 Desember

| Tanggal | Fokus |
|---|---|
| 19–25 Nov | Sistem level dan XP, beli kavling, animasi gerobak tengah malam |
| 26 Nov – 2 Des | Traktor dan membajak, karyawan |
| 3–9 Des | Kontrak FHEVM, uji di mock, integrasi Relayer SDK |
| 10–14 Des | Deploy ke Sepolia, polish, dokumentasi, video demo |

> **Peringatan:** menyisakan kontrak untuk minggu-minggu terakhir itu berisiko, karena bagian onchain yang dinilai. Saran: kontrak inti (bedeng terenkripsi dan serangan) mulai dikerjakan **sekarang**, paralel dengan fitur level. Fitur seperti tanah dan karyawan menyusul setelah fondasinya terbukti jalan di Sepolia.

## 12. Status

| Item | Status |
|---|---|
| Loop harian, 7 hari per musim, festival, Gazette | ✅ Sudah (simulasi) |
| Sumur, perah susu, kincir, peta, musik dan SFX | ✅ Sudah |
| Logo, favicon, loading screen pixel | ✅ Sudah |
| Hadiah festival 1.000 cUSDT, ikon koin gold | ✅ Sudah |
| cUSDT shop: outfit, cat rumah, sepeda dan skuter, cincin dan pernikahan, kirim uang ke orang tua | ✅ Sudah |
| Pisah state permanen / per musim (`frontend/src/game/progress.ts`) | ✅ Sudah (24 Nov) |
| Level dan XP (Lv1–Lv5), kartu level up, bar XP di kartu status | ✅ Sudah |
| Target musim (Farm Office) dan event harian: Hari Pasar (hari 4), pedagang keliling (hari 5) | ✅ Sudah |
| Beli kavling (Lv2): 3 kavling, bedeng liar dibersihkan dengan cangkul | ✅ Sudah |
| Gerobak tengah malam (cutscene) | ✅ Sudah |
| Traktor dan membajak (Lv3): sewa / beli, tombol T, bonus baris lurus | ✅ Sudah |
| Karyawan (Lv4): maks. 3, ditugaskan per ladang | ✅ Sudah |
| Lelang tanah tertutup (hari 6) dan kontrak co-op (Lv5) | ✅ Sudah |
| Musim Cepat untuk juri (menu utama) | ✅ Sudah |
| Kandang 3 → 5 sapi dan ayam (telur) | ✅ Sudah (branch `feat/onchain-integration`) |
| Upgrade rumah: dapur (keran di teras, susu dan telur +30%) | ✅ Sudah |
| Pembeli tengah malam level 2 (pedagang kota, harga +15%) | ✅ Sudah |
| Traktor bajak 2 baris (Double Plough) | ✅ Sudah |
| Pita festival dan papan desa di alun-alun (target + pita) | ✅ Sudah |
| Kontrak FHEVM `HushfarmGame.sol` (17 tes mock) | ✅ Sudah |
| Relayer SDK, burner wallet, sponsor `/api/fund`, mode practice tanpa wallet | ✅ Sudah |
| Deploy Sepolia dan tes end-to-end | ⏳ Menunggu wallet deploy `0x8742135D2D14190fE1801FD2245c1b9A60a824b8` diisi ETH Sepolia |
| Video demo | ⬜ Belum |

## 13. Catatan implementasi (24 November 2026)

Yang dibuat sedikit berbeda dari rencana awal, beserta alasannya:

| Rencana awal | Yang diimplementasikan | Alasan |
|---|---|---|
| Kavling +16 bedeng | **4 × 3 = 12 bedeng** per kavling: West Field ($1.500), Back Lot ($2.500), North Meadow ($4.000) | Ruang kosong di sekitar homestead terbatas (paddock, ladang gandum, videotron, jalan) |
| Tanah liar baru bisa dipakai setelah Lv3 (traktor) | Lv2 sudah bisa **membersihkan bedeng satu per satu dengan cangkul**; traktor (Lv3) membajak sekaligus dan memberi bonus | Tanpa ini, tanah yang dibeli di Lv2 akan menganggur sampai festival |
| Barisan rapi = bonus, berantakan = mengurangi hasil | Lurus: bonus +2, agak lurus: +1, miring: 0 (tanpa penalti). Bonus = peluang **25% per poin** dapat 1 hasil tambahan saat panen | Lebih adil untuk pemain baru; tetap terasa |
| Karyawan memanen ke tas | Karyawan memanen **ke shipping bin** (terjual malam berikutnya) | Pemain tidak perlu mengangkut hasil karyawan |
| Lelang untuk kavling khusus | Lelang untuk **kavling termurah yang belum dimiliki**; gold ditahan saat menawar, dikembalikan kalau kalah | Tidak perlu lahan tambahan di peta |
| Peringkat festival dari keuntungan musim | Keuntungan = gold akhir − gold awal musim + nilai isi tas, bin, dan susu. Tetangga: gold musim ini − 300 | Pembelian (kavling, traktor, upah) mengurangi skor musim itu, tapi menguntungkan di musim berikutnya |

Lokasi kode:
- `frontend/src/game/progress.ts`: level, XP, target, kavling, traktor, karyawan, event harian, lelang, kontrak, Musim Cepat.
- `frontend/src/game/world.ts`: `PARCELS`, `plotPosition()` untuk bedeng kavling (index 16–51), `PEDDLER_SPOT`.
- `frontend/src/game/store.ts`: bedeng liar, XP dan penghitung target, gerobak tengah malam, `overnight()` dengan karyawan dan event, festival berdasarkan keuntungan, `newSeason()` yang membawa progres.
- `frontend/src/components/hud/FarmOffice.tsx`: Farm Office (Goals, Land, Tractor, Farmhands, Co-op) dan kartu level up.
- `frontend/src/components/scene/Farm.tsx`, `Plot.tsx`, `Player.tsx`, `Cutscene.tsx`: kavling, papan For Sale, traktor, karyawan, pedagang, cutscene gerobak.

## 14. Ide terkait (belum diputuskan)

- **Pasar Festival** (prediction market ala Polymarket dengan taruhan terenkripsi dan pool parimutuel yang diselesaikan oleh hasil festival). Untuk lomba, hanya dengan **cUSDT testnet**. Taruhan dengan uang sungguhan dilarang di Indonesia (KUHP Pasal 303, UU ITE Pasal 27) dan butuh lisensi di negara lain.
- **Monetisasi lain:** sponsor festival dan videotron, kosmetik musiman, Season Pass, Lembah Privat untuk komunitas, fee pasar tanah.
- **Jangan publikasikan apa pun tentang Hushfarm** sebelum lomba selesai. Profil GitHub pixel-art disimpan lokal di `~/Documents/myproject/dominicsfrank` dan belum di-push.
