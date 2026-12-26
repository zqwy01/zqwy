---
created: 2026-12-07
modified: 2026-12-24
---

Delta Chat on sõnumside rakendus, mis töötab tavalise e-posti peal ja muudab kirjad vestlusteks. Selle peamine eelis on see, et registreerumiseks ei ole vaja telefoninumbrit ja vestlused on kaitstud otspunktist otspunkti krüpteerimisega.

Siin on samm-sammult juhend Delta Chat-i paigaldamiseks ja seadistamiseks.

### 📥 Samm 1: paigalda rakendus

Delta Chat on saadaval kõigil peamistel platvormidel. Sa selle tasuta alla laadida ametlikest rakenduste poodidest või [arendaja veebilehelt](https://delta.chat/ru/download).

- **iOS / iPhone**: [App Store'i](https://apps.apple.com/app/delta-chat/id1459523234) kaudu.
- **Android**: [Google Play](https://play.google.com/store/apps/details?id=chat.delta) või [F-Droid](https://f-droid.org/app/com.b44t.messenger) kaudu.
- **Windows**: [Microsoft Store'i](https://apps.microsoft.com/detail/9pjtxx7hn3pk) kaudu või käsuga `winget install 9PJTXX7HN3PK`.
- **macOS**: [Homebrew](https://formulae.brew.sh/cask/deltachat) (`brew install --cask deltachat`) kaudu või [ametlikult veebilehelt](https://delta.chat/ru/download).
- **Linux**: saadaval [Flatpakina](https://flathub.org/apps/chat.delta.desktop) (`flatpak install flathub chat.delta.desktop`), AppImage, DEB, RPM ja Snapina.

Täielik allalaadimislinkide loend on Delta Chat-i ametlikul lehel: [https://delta.chat/ru/download](https://delta.chat/ru/download).

### ⚙️ Samm 2: seadista konto

Pärast paigaldamist on sul kaks peamist võimalust alustamiseks.

#### Meetod 1: kiirseadistamine (soovitatav)

See on kõige kiirem ja lihtsam meetod; see ei nõua olemasolevat e-posti aadressi.

1.  Ava rakendus ja puuduta **„Loo uus profiil"**.
2.  Sisesta nimi või hüüdnimi, mida su kontaktid näevad.
3.  Puuduta **„Nõustu ja loo profiil"**.

Valmis! Rakendus loob sulle automaatselt juhusliku konto Chatmaili serveris. Sa ei pea midagi seadistama, parooli või telefoninumbrit meeles pidama — kõik volitusandmed talletatakse turvaliselt sinu seadmes. Chatmaili serverite kohta saad rohkem lugeda [projekti ametlikult veebilehelt](https://chatmail.at).

#### Meetod 2: kasuta olemasolevat e-posti kontot

Kui tahad oma praegust e-posti aadressi Delta Chatiga kasutada:

1.  Ava rakendus ja vali **„Kasuta teist serverit"** või **„Logi sisse e-postiga"**.
2.  Sisesta oma e-posti aadress ja parool.
3.  Rakendus proovib automaatselt tuvastada sinu postiserveri seaded (IMAP/SMTP).

> **Oluline nipp**: mõnede e-posti teenusepakkujate (näiteks Gmail) puhul pead oma tavalise kontoparooli asemel looma ja kasutama erilist **„rakenduse parooli"**. Gmaili rakenduse parooli loomise juhised on [Google'i abilehel](https://support.google.com/accounts/answer/185833).

Arendajad soovitavad ka **eraldi e-posti aadressi** spetsiaalselt Delta Chat jaoks, et sa ei segaks tavalist kirjavahetust kiirsõnumitega.

### 👥 Samm 3: lisa kontaktid

Pärast seadistamist saad vestlusi alustada mitmel viisil:

- **Skanni QR-kood**: kõige turvalisem meetod. Kohtudes omavahel, skannige üksteise QR-koode, et vahetada krüpteerimisvõtmeid.
- **Kutselink**: saada oma isiklik kutselink mõne muu kanaliga (SMS, teine sõnumside rakendus, sotsiaalvõrgustikud).
- **E-posti aadressi järgi**: kui tead kellegi e-posti aadressi, võid talle otse kirjutada. Sõnum jõuab kohale isegi siis, kui saajal pole Delta Chat-i paigaldatud.

Rohkem kasutusjuhtumeid ja vastuseid korduma kippuvatele küsimustele on kogutud [Delta Chati ametlikus dokumentatsioonis (FAQ)](https://delta.chat/ru/help).

### 💻 Mitme seadme kasutamine

Sama Delta Chati kontot saad kasutada nii telefonis kui ka arvutis. Selleks:

1.  Vali uues seadmes **„Lisa teise seadmena"**.
2.  Seadmes, kus konto on juba seadistatud, mine jaotisse **Seaded → Lisa teine seade**.
3.  Skanni ekraanil ilmuv QR-kood uue seadmega. Sinu sõnumid ja kontaktid sünkroniseeritakse.

Kui vajad üksikasjalikumat juhendit, on täielik dokumentatsioon saadaval [Delta Chati ametlikus wiki's](https://deltachat.wiki).
