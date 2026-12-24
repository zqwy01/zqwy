/* music/covers.js — обложки каталога и общий полноэкранный просмотрщик. */
import { installCoverLightbox, setCoverImage } from "../shared/cover-lightbox.js";

export function install(P) {
  installCoverLightbox(P);
  Object.assign(P, { coverNode });


  function coverNode(album, image, letter) {
    const fallbackLetter = album && album.title
      ? album.title.replace(/^!/, "").charAt(0) || "♪"
      : "♪";
    const src = album && album.cover ? P.assetUrl(album.cover) : "";
    setCoverImage(image, letter, src, fallbackLetter);
  }
}
