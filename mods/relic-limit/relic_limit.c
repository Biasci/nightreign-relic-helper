/*
 * relic-limit: alza il numero massimo di reliquie in Elden Ring Nightreign.
 *
 * Il gioco legge il massimo da una funzione che restituisce una costante:
 *     nightreign.exe+0x1F5A70:  B8 9E 07 00 00   mov eax, 1950
 *                               C3               ret
 * La usano il blocco della spedizione ("Too many relics in possession"), il blocco
 * degli acquisti e il calcolo dei posti liberi. La DLL cambia solo quel numero, e
 * solo se i byte sono esattamente quelli attesi: dopo un aggiornamento del gioco
 * non tocca nulla e lo scrive nel log.
 *
 * Il tetto reale è l'inventario del salvataggio: 3072 voci condivise con tutti gli
 * altri oggetti. Per questo il valore è limitato a MAX_ALLOWED.
 */
#include <windows.h>
#include <stdio.h>

#define FUNC_RVA        0x1F5A70
#define VANILLA_LIMIT   1950
#define DEFAULT_LIMIT   2000
#define MAX_ALLOWED     2900

static wchar_t g_dir[MAX_PATH];

static void log_line(const char *fmt, ...)
{
    wchar_t path[MAX_PATH];
    swprintf(path, MAX_PATH, L"%ls\\relic-limit.log", g_dir);
    FILE *f = _wfopen(path, L"a");
    if (!f) return;
    SYSTEMTIME t;
    GetLocalTime(&t);
    fprintf(f, "%04d-%02d-%02d %02d:%02d:%02d ", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
    va_list ap;
    va_start(ap, fmt);
    vfprintf(f, fmt, ap);
    va_end(ap);
    fputc('\n', f);
    fclose(f);
}

static int read_limit(void)
{
    wchar_t ini[MAX_PATH];
    swprintf(ini, MAX_PATH, L"%ls\\relic-limit.ini", g_dir);
    int v = GetPrivateProfileIntW(L"relics", L"max_relics", DEFAULT_LIMIT, ini);
    if (v < VANILLA_LIMIT) v = VANILLA_LIMIT;
    if (v > MAX_ALLOWED) v = MAX_ALLOWED;
    return v;
}

static void apply_patch(void)
{
    unsigned char *base = (unsigned char *)GetModuleHandleW(NULL);
    unsigned char *code = base + FUNC_RVA;
    const unsigned char expected[6] = {0xB8, 0x9E, 0x07, 0x00, 0x00, 0xC3};

    /* Solo dentro nightreign.exe, e solo se l'indirizzo cade nell'immagine del gioco. */
    wchar_t exe[MAX_PATH];
    GetModuleFileNameW(NULL, exe, MAX_PATH);
    const wchar_t *name = wcsrchr(exe, L'\\');
    name = name ? name + 1 : exe;
    if (_wcsicmp(name, L"nightreign.exe") != 0) {
        log_line("Caricata in %ls, non in nightreign.exe: nessuna modifica.", name);
        return;
    }
    IMAGE_DOS_HEADER *dos = (IMAGE_DOS_HEADER *)base;
    IMAGE_NT_HEADERS64 *nt = (IMAGE_NT_HEADERS64 *)(base + dos->e_lfanew);
    if (nt->OptionalHeader.SizeOfImage < FUNC_RVA + sizeof expected) {
        log_line("Immagine del gioco troppo piccola: nessuna modifica.");
        return;
    }

    if (memcmp(code, expected, sizeof expected) != 0) {
        log_line("Byte inattesi a nightreign.exe+0x%X (%02X %02X %02X %02X %02X %02X): "
                 "versione del gioco diversa, nessuna modifica.",
                 FUNC_RVA, code[0], code[1], code[2], code[3], code[4], code[5]);
        return;
    }

    int limit = read_limit();
    DWORD old;
    if (!VirtualProtect(code + 1, 4, PAGE_EXECUTE_READWRITE, &old)) {
        log_line("VirtualProtect fallita (%lu), nessuna modifica.", GetLastError());
        return;
    }
    memcpy(code + 1, &limit, 4);
    VirtualProtect(code + 1, 4, old, &old);
    FlushInstructionCache(GetCurrentProcess(), code, 6);
    log_line("Limite reliquie: %d -> %d.", VANILLA_LIMIT, limit);
}

BOOL WINAPI DllMain(HINSTANCE inst, DWORD reason, LPVOID reserved)
{
    (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(inst);
        GetModuleFileNameW(inst, g_dir, MAX_PATH);
        wchar_t *slash = wcsrchr(g_dir, L'\\');
        if (slash) *slash = L'\0';
        apply_patch();
    }
    return TRUE;
}
