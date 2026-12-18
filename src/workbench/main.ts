import "./styles.css";
import { mountWorkbench } from "./workbench-app";

const root = document.getElementById("app");
if (root) {
    mountWorkbench(root);
}
