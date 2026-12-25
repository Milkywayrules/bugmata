# Natural Indonesian

Translated Indonesian is easy to spot: the grammar is right, but nobody talks like that. Ask of every sentence: **which English sentence is behind this?** If you can rebuild it word for word, start again from the idea.

## Choose the register first

| Place | Reader is | We are | Tone |
| --- | --- | --- | --- |
| TikTok, Instagram, Threads, Facebook | kamu | kami, or nobody | Casual, typed the way people type: ga, udah, kalo, yg. See [netizen.md](netizen.md) |
| Voices and subtitles in videos | kamu, or lo | the character | Casual, as spoken: nggak, udah, kalau, sih, kok |
| X, Bluesky | kamu, kalian | kami, or aku for a person | Casual, also typed as in [netizen.md](netizen.md) |
| LinkedIn, Reddit | kamu, kalian | kami, or aku for a person | Casual with normal spelling, fewer jokes and full sentences |
| Message to someone we know | kamu, or their name | aku | Casual and short |
| Message to a community or company | Kak, Bapak/Ibu, or the team's name | kami | Polite, but not a letter from an office |
| App and website | kamu | kami | Neutral: sudah, tidak. No slang |
| Legal and payment pages | Anda | kami | Formal |

Don't mix registers in one text. "Anda" next to "nggak" sounds wrong. Use Jakarta's "lo/gue" only for a character or a piece that is labelled for it.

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

## Let it sound spoken

This is for posts, videos and jokes. App text keeps the neutral register from the table above.

Perfect written grammar in every line is what gives a joke away. In talk, the feeling sits in small words and in the order of the sentence.

| Word | What it adds | Example |
| --- | --- | --- |
| sih | doubt, or a small complaint | Katanya sih udah fix. |
| kok | surprise, or calmly saying the opposite | Kok error lagi? Di laptopku jalan kok. |
| lah, loh | caught by surprise | Loh, iya. Nanya terus dia. |
| kan | you know this already | Kan udah aku bilang. |
| dong, deh | pushing, or giving in | Cek dulu dong. Ya udah deh. |
| mah | brushing it off | Itu mah alasan doang. |

- **Put the news first and the person last:** "Nanya terus dia" and not "Dia bertanya terus".
- **Repeat for effect:** nggak dibales-bales, dari tadi muter-muter doang.
- **Leave out the subject** when everybody knows who it is.
- **One small word in a sentence is usually enough.** Three of them sound like an advert that wants to be young.

## Patterns to remove

- **Mirrored English idioms:** "kata terakhir di tangan manusia" (the last word), "di penghujung hari" (at the end of the day), "membawa ke level berikutnya".
- **"Tidak hanya X, tetapi juga Y"** and "bukan sekadar X, melainkan Y".
- **Office filler:** dalam rangka, guna, merupakan, tersebut, terkait, adapun, di era digital, solusi.
- **"Anda dapat dengan mudah".** Say what happens.
- **Passive with "oleh" in casual text:** "Dibuat oleh tim bugmata" becomes "Dari tim bugmata".
- **Too many "-nya", "yang" and "untuk"** in one sentence. Split it.
- **Slang in every word.** One or two casual words are enough. More looks like a brand that tries too hard.

## Corrections

The first rows come from our own first drafts. Add every correction from the owner here.

| Before | After | Why |
| --- | --- | --- |
| Beres! Udah jalan. | Udah aku fix, coba lagi ya. | This is what people type in chat |
| Kata terakhir tetap di tangan manusia. Later: Yang nge-close tetap orang. | Katanya sih udah fix. | The first is an English idiom, and the second is a slogan that nobody would say. So we dropped the idea and took a sentence that people already say at work |
| Akar masalahnya ketemu! | Ketemu root cause-nya! | People keep the English term |
| Tes hijau belum tentu bug-nya hilang. | Test-nya ijo semua, soalnya test-nya yang diganti. | Lesson replaced by the situation |
| Baru fix | Beneran fix | "Baru" also reads as "just now" |
| Pesanku belum mendapat jawaban. | Udah nanya dari tadi, nggak dibales-bales. | This is how people complain |
| Captions with "nggak", "kalau" and "yang" everywhere | ga, kalo, and yg mixed with yang | Correct, but almost nobody types that. The owner picked the typed version |
| siapa yang berhak bilang bug udah beres? | siapa yang boleh nge-close tiket: dev atau QA? | A question that people can answer |

## Where this comes from

The general method follows [blader/humanizer](https://github.com/blader/humanizer), and the "which English sentence is behind this" question comes from [adhiprib/humanizer-indonesia](https://github.com/adhiprib/humanizer-indonesia). Both are MIT. How people type on social media comes from [warganetizer](https://github.com/dipqi/warganetizer), see [netizen.md](netizen.md#where-this-comes-from). We did not install humanizer-indonesia: it is made for academic and semi-formal text, and it asks for English terms in italics with a translation, which is the opposite of what a caption needs.

The word lists are a first version based on judgment. The owner's corrections win over anything on this page.
