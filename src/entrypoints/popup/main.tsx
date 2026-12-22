import { render } from "@solidjs/web";

import "@/styles/app.css";
import { readInitialState } from "@/popup/initial";
import { ScrollArea } from "@/ui/components/scroll-area";

import { App } from "./App";

const query = window.matchMedia("(prefers-color-scheme: dark)");
const applyColorScheme = () => {
    document.documentElement.classList.toggle("dark", query.matches);
};
applyColorScheme();
query.addEventListener("change", applyColorScheme);

const initial = await readInitialState();

render(
    () => (
        <ScrollArea class="flex max-h-150 flex-col">
            <App initial={initial} />
        </ScrollArea>
    ),
    document.getElementById("root")!
);
