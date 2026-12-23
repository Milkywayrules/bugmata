# Natural Indonesian

Translated Indonesian is easy to spot: the grammar is right, but nobody talks like that. Ask of every sentence: **which English sentence is behind this?** If you can rebuild it word for word, start again from the idea.

## Choose the register first

| Place | Reader is | We are | Tone |
| --- | --- | --- | --- |
| TikTok, Instagram, Threads, Facebook | kamu | kami, or nobody | Casual: udah, nggak, banget, sih, kok |
| LinkedIn, X, Bluesky, Reddit | kamu, kalian | kami, or aku for a person | Casual, with fewer jokes and full sentences on LinkedIn |
| Message to someone we know | kamu, or their name | aku | Casual and short |
| Message to a community or company | Kak, Bapak/Ibu, or the team's name | kami | Polite, but not a letter from an office |
| App and website | kamu | kami | Neutral: sudah, tidak. No slang |
| Legal and payment pages | Anda | kami | Formal |

Don't mix registers in one text. "Anda" next to "nggak" sounds wrong. Leave out Jakarta's "lo/gue" unless the owner asks for it.

## Keep the English words that people use at work

Software people mix English into Indonesian. Translating these words is what makes a text sound odd:

> bug, fix, error, test, tester, QA, dev, deploy, staging, production, merge, PR, review, release, close, reopen, ticket or tiket, root cause, happy path, edge case, screenshot, link, login, update, tool, open source

Write the Indonesian prefix with a hyphen: di-fix, di-deploy, di-merge, nge-close, nge-review, bug-nya, test-nya.

Use Indonesian where people do: coba, cek, jalan (it works), kirim, simpan, bayar, akun, tombol, laporan, orang yang nemu bug-nya.

| Sounds translated | Sounds normal |
| --- | --- |
| kutu, galat, peramban, tangkapan layar | bug, error, browser, screenshot |
| akar masalahnya ditemukan | ketemu root cause-nya |
| alur normal, jalur bahagia | happy path |
| memperbaiki kutu tersebut | nge-fix bug-nya |
| lulus semua pengujian | test-nya ijo semua |
| di mesin saya berfungsi | di laptopku jalan kok |

In the app, use the word that Indonesian apps already show, such as "Pembayaran berhasil" and not "Terbayar".

## Patterns to remove

- **Mirrored English idioms:** "kata terakhir di tangan manusia" (the last word), "di penghujung hari" (at the end of the day), "membawa ke level berikutnya".
- **"Tidak hanya X, tetapi juga Y"** and "bukan sekadar X, melainkan Y".
- **Office filler:** dalam rangka, guna, merupakan, tersebut, terkait, adapun, di era digital, solusi.
- **"Anda dapat dengan mudah".** Say what happens.
- **Passive with "oleh" in casual text:** "Dibuat oleh tim usetarsee" becomes "Dari tim usetarsee".
- **Too many "-nya", "yang" and "untuk"** in one sentence. Split it.
- **Slang in every word.** One or two casual words are enough. More looks like a brand that tries too hard.

## Corrections

The first rows come from our own first drafts. Add every correction from the owner here.

| Before | After | Why |
| --- | --- | --- |
| Beres! Udah jalan. | Udah aku fix, coba lagi ya. | This is what people type in chat |
| Kata terakhir tetap di tangan manusia. | Yang nge-close tetap orang. | English idiom |
| Akar masalahnya ketemu! | Ketemu root cause-nya! | People keep the English term |
| Tes hijau belum tentu bug-nya hilang. | Test-nya ijo semua, soalnya test-nya yang diganti. | Lesson replaced by the situation |
| Baru fix | Beneran fix | "Baru" also reads as "just now" |
| siapa yang berhak bilang bug udah beres? | siapa yang boleh nge-close tiket: dev atau QA? | A question that people can answer |

## Where this comes from

The general method follows [blader/humanizer](https://github.com/blader/humanizer), and the "which English sentence is behind this" question comes from [adhiprib/humanizer-indonesia](https://github.com/adhiprib/humanizer-indonesia). Both are MIT. We did not install the Indonesian one: it is made for academic and semi-formal text, and it asks for English terms in italics with a translation, which is the opposite of what a caption needs.

The word lists are a first version based on judgment. The owner's corrections win over anything on this page.
