import { registerRootComponent } from "expo";
import { installGlobalErrorHandlers } from "./src/errors/installGlobalHandlers";
import SiteApp from "./SiteApp";

installGlobalErrorHandlers();
registerRootComponent(SiteApp);