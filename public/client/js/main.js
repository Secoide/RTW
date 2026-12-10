import { initMenuClick } from "./events/navigation/handle-menu-click.js";
import { initHome } from "./bootstrap/home-init.js";
import { carregarUltimaPaginaMenu } from "./services/ui/page-loader.js";
import { initSantaDropWalkWrapper } from "./services/ui/christmas-painel-inicio.js";

$(document).ready(async function () {
  if ($("#menu").length) {
    initMenuClick();
    initSantaDropWalkWrapper();
    await initHome();
    carregarUltimaPaginaMenu();
    $("#conteudo").addClass("visivel");
  }
});
