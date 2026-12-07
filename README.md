# Laporan Harian CS — YAPEPAM

Aplikasi laporan bersama untuk 93 CS di Firebase, **tanpa login dan tanpa kode pada URL**.

Alamat aplikasi: **https://laporan-harian-cs-1189f.web.app/**

Siapa pun yang membuka alamat tersebut dapat membaca dan mengubah capaian, absensi, dan catatan Zoom, serta melihat evaluasi mingguan. Semua pengguna mempunyai akses yang sama. Tautan lama dengan fragmen `#akses=...` juga membuka workspace yang sama, lalu fragmen dihapus dari bilah alamat.

Project Firebase: `laporan-harian-cs-1189f`. Database Firestore Standard `(default)` berada di **Jakarta (`asia-southeast2`)**.

## Gabungan dan per DMF

Pada menu **Capaian Laporan** atau **Kehadiran**, pilih **Tampilan → Gabungan** untuk ringkasan seluruh DMF atau **Pisah per DMF** untuk memisahkan DMF 1, DMF 2, dan DMF 3. Filter **DMF** membatasi ringkasan, total capaian, kehadiran, serta daftar CS ke kategori yang dipilih.

Menu Capaian Laporan berisi total CS, sudah/belum lapor, persentase pelaporan, serta total aktivitas. Menu Kehadiran berisi hadir, tidak hadir, persentase kehadiran, dan daftar absensi. Input atau koreksi kehadiran dilakukan di **Form Capaian**, bersama tujuh angka capaian. Tombol **Ubah di form** pada daftar kehadiran membuka formulir untuk CS dan tanggal yang sesuai. Kedua menu berdiri sendiri; tanggal dan pilihan DMF tetap mengikuti konteks yang dipilih saat berpindah menu. Capaian menjumlahkan tujuh aktivitas dari laporan berstatus Sudah Lapor; target total adalah target per CS dikalikan seluruh CS dalam kelompok. Aktivitas tanpa target tetap menampilkan capaian tanpa persentase.

Pencarian nama dan filter status menyaring daftar individu; ringkasan tetap mengikuti tanggal dan DMF yang dipilih. Mode pisah juga mengelompokkan daftar individu menurut DMF. Perubahan status, kehadiran, capaian, dan target langsung memperbarui ringkasan.

## List kehadiran untuk disalin

Di menu **Kehadiran**, atur tanggal, DMF, nama, dan status lalu klik **List Kehadiran**. Daftar teks otomatis dikelompokkan menjadi **Hadir** dan **Tidak Hadir**, dengan nama bernomor dan ringkasan jumlah, tanpa tulisan DMF. Pilihan filter tetap berlaku. CS yang belum mengisi kehadiran otomatis masuk kelompok **Tidak Hadir**. Klik **Salin List** atau blok teks secara manual untuk copas. Jika izin clipboard tidak tersedia, teks dipilih otomatis agar dapat disalin menggunakan Ctrl+C atau ⌘C.

Kehadiran yang kosong, belum memiliki field kehadiran, atau belum memiliki laporan untuk tanggal terpilih otomatis dianggap **Tidak Hadir** pada daftar, filter, ringkasan, list salin, dan riwayat tanggal yang sudah tiba. Default ini dihitung saat membaca data; membuka halaman tidak membuat atau mengubah laporan. Data Hadir yang sudah tersimpan tetap Hadir. Fitur ini menggantikan unduhan CSV.

## Nama CS

Seluruh nama menggunakan huruf kapital. RND dikeluarkan dari roster aktif, sehingga daftar berisi 93 CS. Identitas internal CS lainnya tidak berubah; laporan yang sudah tersimpan tidak dihapus saat merapikan roster.

## Input capaian dan kehadiran

Di **Form Capaian**, kehadiran yang belum diisi otomatis terpilih **Tidak Hadir**. Pilih tanggal dan nama CS, isi **Kehadiran Zoom** serta tujuh capaian, lalu simpan sekali. Jika capaian diisi lengkap, angka, status laporan, dan kehadiran disimpan dalam satu perubahan Firestore. Data lama otomatis dimuat ketika nama atau tanggal dipilih; catatan lain tetap dipertahankan.

Jika memilih **Tidak Hadir**, seluruh kolom capaian boleh dikosongkan dan tombol menjadi **Simpan Tidak Hadir**. Penyimpanan ini hanya memperbarui kehadiran; angka dan status laporan lama tetap dipertahankan. Untuk mengisi capaian sekaligus, isi ketujuh kolom secara lengkap. Saat memilih **Hadir**, seluruh kolom capaian tetap wajib diisi.

Menu **Kehadiran** menampilkan rekap dan status absensi. Gunakan **Ubah di form** untuk melakukan input atau koreksi. Angka capaian 0 tetap boleh disimpan bersama kehadiran Hadir; status laporan mengikuti aturan capaian, sedangkan kehadiran mengikuti pilihan tersendiri.

## Status laporan

Status laporan dapat diubah langsung melalui pilihan **Sudah Lapor / Belum Lapor** pada menu Capaian Laporan. Saat menyimpan Form Capaian, status otomatis menjadi Belum Lapor bila seluruh tujuh angka adalah 0, dan Sudah Lapor bila ada capaian lebih dari 0. Setelah itu status masih bisa dikoreksi manual di rekap.

Laporan lama tanpa status tersimpan mengikuti aturan angka yang sama. Perubahan status tidak menghapus angka capaian, absensi, atau catatan. Ringkasan, filter, dan riwayat mingguan menggunakan status yang sama.

## Pengaturan target

Buka menu **Pengaturan** untuk mengubah target tujuh aktivitas. Isi bilangan bulat 1–99.999; kosongkan untuk aktivitas tanpa target. Klik **Simpan target** untuk menyimpannya bersama di Firestore. Semua pengguna aplikasi dapat mengubah target, sesuai akses publik tanpa login.

Target baru berlaku untuk tanggal yang belum terkunci. Target tanggal terdahulu disimpan secara permanen di `targetDays/{tanggal}` dan tidak ikut berubah ketika pengaturan diganti atau laporan dikoreksi. Penilaian, grafik, peringkat, dan rekap menggunakan target per tanggal tersebut. Angka capaian asli tetap disimpan apa adanya.

Pengaturan berada di `workspaces/{workspaceId}/settings/targets`, dengan field `values` berisi delapan angka atau null dan `updatedAt` berupa timestamp server. Pengubahan metadata workspace dan penghapusan target melalui aplikasi tetap ditolak.

## Persentase dan evaluasi mingguan

Semua persentase dibatasi maksimal **100%**, termasuk detail laporan, rekap gabungan, rekap per DMF, dan tabel evaluasi. Angka capaian asli tetap disimpan dan ditampilkan apa adanya. Aktivitas tanpa target menampilkan tanda “–”.

Menu **Evaluasi Mingguan** menampilkan satu tabel dengan baris aktivitas, target harian, capaian setiap tanggal, serta persentase untuk seluruh periode. Status laporan dan kehadiran ditampilkan pada dua baris bawah. Tidak perlu membuka setiap tanggal. Persentase periode adalah jumlah capaian dibagi jumlah target historis pada setiap tanggal dalam rentang, lalu dibatasi 100%. Jika target berbeda, tabel menampilkan “Bervariasi” dan target masing-masing tanggal pada sel capaiannya. Laporan yang belum ada pada tanggal yang sudah tiba ditampilkan 0; tanggal mendatang ditampilkan “–”.

Kalender **Dari tanggal / Sampai tanggal** berada di kiri atas dan mendukung rentang hingga 366 hari, termasuk lintas bulan atau tahun. Klik **Tampilkan** setelah memilih rentang. Tombol minggu sebelumnya, berikutnya, dan **Minggu ini** menyediakan perpindahan cepat. Pilihan nama CS tetap mengikuti rentang yang sama.

Tampilan awal menggunakan Senin–Minggu berjalan berdasarkan zona waktu Jakarta. Rentang otomatis berganti setiap Senin tanpa menghapus data lama; pemeriksaan dilakukan setiap menit dan saat tab kembali aktif. Rentang yang dipilih manual tetap dipertahankan. Klik **Minggu ini** untuk kembali mengikuti minggu berjalan secara otomatis. Evaluasi sekarang berupa tabel; data evaluasi manual terdahulu di koleksi weekly tetap dipertahankan di database.

Kueri rentang menggunakan batas tanggal `>=` dan `<=` untuk satu CS, dengan indeks `csCode` + `date` yang sudah tersedia. Tidak dibatasi oleh batas jumlah nilai pada kueri `in`.

## Grafik pertumbuhan dan 5 CS terbaik

Di bawah tabel **Evaluasi Mingguan**, grafik menampilkan skor capaian per tanggal untuk CS dan rentang yang dipilih. Garis hijau menunjukkan kenaikan, merah penurunan, dan abu-abu skor tetap. Klik titik, sentuh di HP, atau pilih dengan keyboard untuk melihat tanggal, skor, status laporan, dan perubahan dari hari sebelumnya. Titik kosong berarti belum lapor. Ringkasan menampilkan rata-rata skor, skor tanggal terakhir, jumlah hari sudah lapor, serta perubahan dari tanggal pertama ke tanggal terakhir yang sudah tiba dalam rentang.

Skor harian adalah rata-rata persentase seluruh aktivitas yang memiliki target, dengan bobot yang sama dan setiap aktivitas maksimal 100%. Aktivitas tanpa target dikecualikan. Laporan Belum Lapor atau belum dibuat dihitung nol; hari mendatang tidak dihitung. Skor grafik berbeda dari persentase per aktivitas pada tabel, yang memakai target seluruh jumlah hari dalam rentang. Perubahan skor ditulis dalam **pp (poin persentase)**.

Halaman **Capaian Laporan** menampilkan maksimal lima CS terbaik berdasarkan rata-rata skor sejak Senin sampai tanggal laporan yang dipilih. Peserta harus memiliki setidaknya satu laporan capaian berstatus Sudah Lapor pada periode itu. Jika skor sama, urutan memakai jumlah hari sudah lapor, kenaikan skor, lalu nama dan identitas internal agar konsisten. Filter DMF berlaku untuk peringkat; mode pisah menampilkan lima terbaik untuk setiap DMF. Pencarian nama dan filter status hanya menyaring daftar CS.

Tombol **Lihat grafik** membuka CS dan rentang Senin–tanggal laporan yang sama, sehingga rata-rata pada grafik sama dengan skor peringkat. Perubahan laporan, status, atau target memperbarui hasil secara langsung. Peringkat tidak disimpan sebagai salinan; data minggu terpilih dibaca melalui kueri rentang tanggal yang sudah didukung Firestore. Membuka grafik atau peringkat tidak mengubah laporan.

## Rekap Keseluruhan

Menu **Rekap Keseluruhan**, di samping **Pengaturan**, menjumlahkan tujuh indikator dari seluruh tanggal laporan tersimpan hingga hari ini. Pilih **Gabungan** untuk total semua DMF, **Pisah per DMF** untuk tiga kelompok, atau pilih satu DMF. Ringkasan memuat total CS, tanggal tersimpan, laporan capaian, dan jumlah CS yang melapor. Hanya laporan berstatus Sudah Lapor yang masuk capaian. RND dan nama lain di luar roster aktif tidak dihitung.

Target keseluruhan dijumlahkan dari target historis setiap tanggal tersimpan × jumlah CS pada kelompok. Seluruh kelompok memakai himpunan tanggal yang sama agar hasil DMF 1 + DMF 2 + DMF 3 sama dengan gabungan. Tanggal tanpa data tersimpan tidak menambah target. Persentase maksimal 100%; aktivitas tanpa target menampilkan “–”. Pembaruan laporan langsung memperbarui rekap.

## Target terkunci dan Kamis

Kamis memakai target khusus **Tanya Kabar & Follow-up Potensial**, awalnya **300**, yang dapat diatur di Pengaturan. Hari lain memakai target biasa. Pada laporan pertama, transaksi Firestore mengunci delapan slot target tanggal itu sekaligus menyimpan laporan. Semua CS pada tanggal tersebut memakai snapshot yang sama. Koreksi laporan dan penggantian target tidak dapat mengganti atau menghapus snapshot.

Sebelum menyimpan perubahan pengaturan, aplikasi juga mengunci tanggal lampau yang masih kosong sejak laporan pertama sampai hari ini menggunakan konfigurasi sebelumnya. Dengan demikian, tanggal tanpa laporan pada minggu yang telah berlalu juga tidak mengubah penyebut penilaian saat pengaturan diganti. Target baru berlaku untuk tanggal yang belum terkunci; mengubah pengaturan pada hari yang sudah terkunci tidak mengganti target hari itu.

Migrasi `node scripts/lock-historical-targets.mjs --apply` mengunci seluruh tanggal sejak laporan historis pertama sampai hari migrasi menggunakan konfigurasi yang tersedia pada saat migrasi. Data awal tidak menyimpan riwayat target, sehingga nilai target historis sebelum migrasi tidak dapat dipulihkan secara pasti. Migrasi tidak mengubah angka, status, absensi, atau catatan laporan; dokumen tanggal yang sudah terkunci dilewati ketika dijalankan ulang.

## Data bersama

`public/app-config.json` menunjuk ID workspace yang sudah dipakai sebelumnya. ID tersebut sekarang merupakan konfigurasi publik, bukan kunci akses. Data tetap berada pada `workspaces/{workspaceId}/daily` dan `weekly`; daftar 93 CS berada dalam field `roster` pada dokumen workspace. Perubahan URL tidak memindahkan atau menghapus laporan lama.

Data tersinkron antarperangkat yang terhubung. Internet diperlukan untuk membaca dan menyimpan. Pesan berhasil menyimpan muncul setelah server menerima perubahan. Isian tetap dipertahankan saat simpan gagal atau ada pembaruan ketika formulir sedang diedit.

Aturan Firestore memvalidasi tipe dan rentang angka, tanggal, panjang catatan, serta field laporan. Penghapusan laporan, pengubahan metadata workspace dari aplikasi, dan daftar seluruh workspace tetap ditolak. Aturan merupakan prototype yang telah diperiksa dengan emulator; pastikan akses publik ini sesuai kebutuhan organisasi sebelum membagikannya lebih luas.

Pemilik project dapat mengubah `active` menjadi `false` pada dokumen workspace melalui Firebase Console untuk menutup aplikasi sementara. Pengguna aplikasi tidak dapat mengubah pengaturan tersebut.

## Kolaborasi dan Firebase Hosting

Clone repo privat dengan akun GitHub yang punya akses, lalu siapkan branch sendiri.

```sh
git clone https://github.com/Dzikrullalam/laporan-harian-cs.git
cd laporan-harian-cs
npm ci
git switch -c fitur/nama-perubahan
```

Stage file yang sudah ditinjau dengan `git add <file>`, lalu jalankan `npm run ship -- "Pesan commit"`. Perintah ini menguji perubahan, membuat commit, dan push branch kerja ketika semua tes lulus. Buka pull request (PR) ke `main` dan minta review dari anggota lain. Jika push ditolak, commit lokal tetap tersedia untuk dicoba kembali.

GitHub Actions memeriksa sintaks, menjalankan tes UI, dan menguji Security Rules pada emulator. PR siap direview yang berasal dari branch repo ini mendapat preview Hosting setelah tes lulus. Tautannya tersedia di ringkasan run **Firebase Hosting Preview** dan berlaku tujuh hari. Preview memakai data demo dalam memori. Data preview kembali ke awal saat halaman dimuat ulang.

Deploy production memerlukan PR yang digabung ke `main`, approval dari reviewer lain untuk commit terbaru PR, dan tes yang lulus pada commit hasil merge. Status terkini `main` diperiksa sesaat sebelum deploy. Owner mengaktifkan variabel Actions `FIREBASE_PRODUCTION_ENABLED` menjadi `true` setelah menyetujui deployment production pertama, lalu menggabungkan PR rilis yang sudah di-approve. Selama variabel bernilai `false`, workflow production dilewati.

Paket GitHub saat ini belum menyediakan proteksi branch untuk repo privat ini. Gunakan PR dan review untuk setiap perubahan `main`. Pemeriksaan approval berlaku pada workflow deployment. Credential CI disimpan sebagai GitHub Actions Secret `FIREBASE_SERVICE_ACCOUNT_LAPORAN_HARIAN_CS_1189F`. Workflow CI hanya menerbitkan Hosting untuk project `laporan-harian-cs-1189f`. Akses repo cukup untuk pengembangan lokal dan preview. Anggota tidak perlu login Firebase atau mengunduh service-account key.

## Pemeriksaan lokal

Gunakan Node.js dan Java 21 atau lebih baru:

```sh
npm ci
npm run check
npm run test:ui
npm run test:rules
```

Pengujian UI memakai DOM lokal dan layanan tiruan; pengujian rules memakai emulator `demo-laporan-harian-cs`, bukan database produksi. Pemeriksaan produksi baca saja tersedia melalui `node scripts/check-live.mjs`.

Untuk demo lokal:

```sh
npm run emulators
```

Di terminal lain:

```sh
npm run seed:demo
```

Buka `http://127.0.0.1:5000/?emulator=1`. Mode emulator hanya aktif pada localhost dengan parameter eksplisit tersebut.

## File utama

- `public/index.html`, `public/styles.css`: tampilan.
- `public/app.js`, `public/firebase-client.js`: alur laporan dan koneksi Firestore.
- `public/app-config.json`: ID workspace publik yang dipakai bersama.
- `public/firebase-config.json`: konfigurasi Web App Firebase.
- `data/roster.json`: referensi daftar 93 CS; daftar aktif tetap berada di Firestore.
- `firestore.rules`, `firestore.indexes.json`: aturan akses dan indeks.
- `firebase.json`, `.firebaserc`: konfigurasi deploy.
- `tests/`, `scripts/`: pengujian dan provisioning.

`Laporan_Harian_CS.html` adalah versi asli dengan penyimpanan browser dan tidak dipublikasikan sebagai aplikasi Firebase. Data dari versi file tersebut tidak otomatis dipindahkan ke Firestore.

### Aktivitas gabungan

Tanya Kabar & Follow-up Potensial menjadi satu aktivitas dengan target awal 50. Laporan lama menjumlahkan kedua angka; form, rekap, detail, dan evaluasi mingguan memakai jumlah yang sama. Penyimpanan tetap menggunakan delapan slot lama agar riwayat kompatibel: kolom gabungan membaca slot 1 + 3; saat menyimpan, jumlah ditempatkan pada slot 1 (maksimum 99.999), sisanya pada slot 3. Aktivitas lain tetap pada indeks aslinya. Pengaturan menampilkan tujuh target; target gabungan memakai slot 1, slot 3 diisi null dan tidak dihitung lagi.
