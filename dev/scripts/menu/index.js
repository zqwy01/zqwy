/* Меню сайта: поиск, подсказки, темы, язык и загрузка индекса.
 *
 * menu.js — тонкая точка входа; реализация разбита по модулям
 * в этой папке. Общий контекст P хранит состояние, как и раньше единый IIFE.
 */

import { P, initContext } from "./context.js";
import { install as install_0 } from "./build-info.js";
import { bindEvents } from "./events.js";
import { install as install_1 } from "./note-i18n.js";
import { install as install_2 } from "./i18n.js";
import { install as install_3 } from "./init.js";
import { install as install_4 } from "./search.js";
import { install as install_5 } from "./settings.js";
import { install as install_view } from "./view.js";
import { install as install_color } from "./color.js";
import { install as install_6 } from "./theme.js";
import { install as install_7 } from "./ui.js";

install_0(P);
install_2(P);
install_3(P);
install_4(P);
install_5(P);
install_view(P);
install_color(P);
install_6(P);
install_7(P);
initContext(P);
install_1(P);
bindEvents(P);
