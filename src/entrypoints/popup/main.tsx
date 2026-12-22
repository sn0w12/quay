import { render } from "@solidjs/web";

import "@/styles/app.css";
import { ScrollArea } from "@/ui/components/scroll-area";

import { App } from "./App";

const query = window.matchMedia("(prefers-color-scheme: dark)");
const applyColorScheme = () => {
    document.documentElement.classList.toggle("dark", query.matches);
};
applyColorScheme();
query.addEventListener("change", applyColorScheme);

render(
    () => (
        <ScrollArea class="flex max-h-150 flex-col">
            <App />
        </ScrollArea>
    ),
    document.getElementById("root")!
);
