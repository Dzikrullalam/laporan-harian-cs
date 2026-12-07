# Laporan Harian CS

- Mulai dari `main` terbaru dan gunakan branch kerja untuk setiap perubahan.
- Gunakan Node.js 24 dan Java 21 atau lebih baru. Instal dependensi dengan `npm ci`. Jalankan `npm run check`, `npm run test:ui`, dan `npm run test:rules`. Gunakan emulator untuk menguji perubahan data.
- Setelah perubahan ditinjau dan siap dikirim, stage file yang relevan dan jalankan `npm run ship -- "Pesan commit"`. Perintah ini menjalankan tes, commit, dan push branch kerja. Ajukan PR ke `main` untuk review anggota lain.
- Periksa run **Firebase Hosting Preview** pada PR. Preview memakai data demo dan kedaluwarsa setelah tujuh hari.
- Deploy production pertama menunggu persetujuan eksplisit owner. Pemilik repo mengendalikan `FIREBASE_PRODUCTION_ENABLED`. Setelah diaktifkan, deployment production memakai PR yang sudah di-approve, digabung ke `main`, dan lulus tes.
- Simpan kredensial CI di GitHub Actions Secrets. Jangan commit kunci, token, file akses, atau ekspor data pengguna.
- Perubahan aplikasi dan Hosting harus mempertahankan konfigurasi Firebase, akun pengguna, serta data yang ada. Perubahan aturan Firestore atau database memerlukan permintaan terpisah.
