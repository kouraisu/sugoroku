import titleBg from '../assets/images/title_bg_1797473504304.jpg';
import boardTableBg from '../assets/images/board_table_bg_1797473504557.jpg';
import charKitsune from '../assets/images/char_kitsune_1797473505348.jpg';
import charTanuki from '../assets/images/char_tanuki_1797473504131.jpg';
import charKappa from '../assets/images/char_kappa_1797473505976.jpg';
import charManeki from '../assets/images/char_maneki_1797473506509.jpg';
import { CharacterId } from './types';

export const TITLE_BG = titleBg;
export const BOARD_TABLE_BG = boardTableBg;

export const CHARACTER_AVATARS: Record<CharacterId, string> = {
  kitsune: charKitsune,
  tanuki: charTanuki,
  kappa: charKappa,
  maneki: charManeki,
};
