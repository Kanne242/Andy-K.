"""Startpunkt (auch für den Bau als .exe / .app)."""
import sys
import traceback

from akpl.server import main

if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        print("\nAK PERFORMANCE//LAB konnte nicht starten. Bitte diese Meldung abfotografieren.")
        if getattr(sys, "frozen", False):
            input("Enter drücken zum Schließen ...")
