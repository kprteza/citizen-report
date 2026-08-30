import { registerRootComponent } from "expo";
import { installGlobalErrorHandlers } from "./src/errors/installGlobalHandlers";
import App from "./App";

installGlobalErrorHandlers();

registerRootComponent(App);
