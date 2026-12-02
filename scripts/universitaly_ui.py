"""Local desktop interface for the Universitaly checker."""

import os
import queue
import subprocess
import sys
import threading
import tkinter as tk
from pathlib import Path
from tkinter import ttk

from check_universitaly import detect_status


def main():
    root = tk.Tk()
    root.title("JEEXPERT · Suivi Universitaly")
    root.geometry("770x440")
    root.minsize(630, 350)

    panel = ttk.Frame(root, padding=18)
    panel.pack(fill="both", expand=True)
    ttk.Label(panel, text="Suivi Universitaly", font=("Segoe UI", 19, "bold")).pack(anchor="w")
    ttk.Label(panel, text="Lecture seule dans Airtable · Résultats CSV en local").pack(anchor="w", pady=(0, 12))

    email = tk.StringVar()
    show_browser = tk.BooleanVar()
    status = tk.StringVar(value="Prêt")
    ttk.Label(panel, text="E-mail du compte Universitaly").pack(anchor="w")
    entry = ttk.Entry(panel, textvariable=email, width=48)
    entry.pack(anchor="w")
    ttk.Checkbutton(panel, text="Afficher Chromium", variable=show_browser).pack(anchor="w")

    actions = ttk.Frame(panel)
    actions.pack(fill="x", pady=8)
    output = tk.Text(panel, wrap="word", state="disabled", padx=8, pady=8)
    output.pack(fill="both", expand=True)
    ttk.Label(panel, textvariable=status).pack(anchor="w", pady=(6, 0))
    messages = queue.Queue()

    def write(value, clear=False):
        output.configure(state="normal")
        if clear:
            output.delete("1.0", "end")
        output.insert("end", value)
        output.see("end")
        output.configure(state="disabled")

    def demo():
        examples = ("Visto rilasciato", "Visto rifiutato", "Domanda rinunciata", "Pre-enrollment draft")
        write("Exemples simulés\n\n", clear=True)
        for example in examples:
            write(f"{example} → {detect_status(example)}\n")
        status.set("Démo terminée")

    def run_checker(command):
        env = dict(os.environ, DRY_RUN="1", PYTHONIOENCODING="utf-8")
        try:
            with subprocess.Popen(command, env=env, stdout=subprocess.PIPE,
                                  stderr=subprocess.STDOUT, text=True, encoding="utf-8",
                                  errors="replace") as process:
                for line in process.stdout:
                    messages.put(("output", line))
                messages.put(("done", process.wait()))
        except OSError as error:
            messages.put(("output", f"{error}\n"))
            messages.put(("done", 1))

    def start(all_accounts=False):
        account = email.get().strip()
        if not all_accounts and not account:
            status.set("Saisissez l’e-mail du compte Universitaly.")
            entry.focus_set()
            return
        command = [sys.executable, "-u", str(Path(__file__).with_name("check_universitaly.py"))]
        if not all_accounts:
            command.extend(["--only", account])
        if show_browser.get():
            command.append("--show")
        for button in buttons:
            button.state(["disabled"])
        status.set("Vérification en cours…")
        write("", clear=True)
        threading.Thread(target=run_checker, args=(command,), daemon=True).start()

    def poll():
        while not messages.empty():
            kind, value = messages.get_nowait()
            if kind == "output":
                write(value)
            else:
                status.set("Vérification terminée" if value == 0 else "Vérification interrompue")
                for button in buttons:
                    button.state(["!disabled"])
        root.after(100, poll)

    buttons = [
        ttk.Button(actions, text="Vérifier ce compte", command=start),
        ttk.Button(actions, text="Vérifier tous les comptes", command=lambda: start(True)),
        ttk.Button(actions, text="Voir une démo", command=demo),
    ]
    for button in buttons:
        button.pack(side="left", padx=(0, 8))
    root.protocol("WM_DELETE_WINDOW", lambda: root.destroy() if not buttons[0].instate(["disabled"]) else None)
    root.after(100, poll)
    demo()
    root.mainloop()


if __name__ == "__main__":
    main()
