/* music/covers.js — обложки каталога и общий полноэкранный просмотрщик. */
import { installCoverLightbox } from "../shared/cover-lightbox.js";

export function install(P) {
  installCoverLightbox(P);
  Object.assign(P, { coverNode });


  function coverNode(album, image, letter) {
    if (!image || !letter) return;
    const fallbackLetter = album && album.title
      ? album.title.replace(/^!/, "").charAt(0) || "♪"
      : "♪";
    if (album && album.cover) {
      // A missing file must never leave an empty hole: fall back to the letter.
      image.onload = () => { image.hidden = false; letter.hidden = true; };
      image.onerror = () => {
        image.hidden = true;
        letter.hidden = false;
        letter.textContent = fallbackLetter;
      };
      image.src = P.assetUrl(album.cover);
      image.hidden = false;
      letter.hidden = true;
    } else {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
      image.hidden = true;
      letter.hidden = false;
      letter.textContent = fallbackLetter;
    }
  }
}
