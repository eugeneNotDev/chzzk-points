import { CAFE } from "../../cafe/on";
import { CafeShop, ShopPage } from "./Shop";

export default function Titles() {
  return CAFE ? <CafeShop first="title" /> : <ShopPage kind="title" />;
}
