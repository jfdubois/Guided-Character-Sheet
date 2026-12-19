import { FileSystemAdapter, Notice, Plugin, normalizePath, requestUrl } from 'obsidian';
import { fetchPinnedSourceBundle, fetchSourceTree, pinnedSourceUrl, type SourceSnapshot, type SourceTreeEntry, type SourceTreeRequest } from './source-tree';
import { SourceStore, createFileSystemAdapter, type SourceStoreAdapter } from './source-store';
import { GuidedCharacterSheetSettingTab, type SettingsActions } from './settings';
import { DEFAULT_SETTINGS, formatComparisonNotice, validateSettings, type GuidedCharacterSheetSettings } from './settings-model';
import { OperationMutex } from './operation-mutex';
import { resolvePluginDirectory } from './plugin-path';
import { CharacterView, CHARACTER_VIEW_TYPE } from './character-view';
import { createSourceIndex, createSourceReader, type SourceIndex, type SourceReader } from './character-sources';
import { CharacterStore } from './character-store';
import type { OfficialConfigurationContext } from './official-configuration';

export interface SourceRefreshDependencies {
  request: SourceTreeRequest;
  operations: OperationMutex;
  store: Pick<SourceStore, 'readSnapshotState' | 'download'>;
  requestJson: (url: string) => Promise<unknown>;
  fetchText: (url: string) => Promise<string>;
  fetchBytes: (entry: SourceTreeEntry, snapshot: SourceSnapshot) => Promise<ArrayBuffer>;
  notify: (message: string) => void;
  onProgress?: (completed: number, total: number) => void;
}

export function refreshSourceSnapshot(dependencies: SourceRefreshDependencies): Promise<void> {
  return dependencies.operations.run(async () => {
    try {
      const existing = await dependencies.store.readSnapshotState(dependencies.request);
      if (existing.state === 'legacy-pack-only') dependencies.notify('Legacy source snapshot found; downloading metadata to repair it.');
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('Source snapshot is unavailable')) throw error;
    }
    const { snapshot, entries } = await fetchPinnedSourceBundle(dependencies.request, dependencies.requestJson, dependencies.fetchText);
    await dependencies.store.download(
      dependencies.request,
      entries,
      snapshot,
      (entry) => dependencies.fetchBytes(entry, snapshot),
      { verifyGitBlobs: true, onProgress: dependencies.onProgress },
    );
    dependencies.notify(`Downloaded ${entries.length} source files.`);
  });
}

export default class GuidedCharacterSheetPlugin extends Plugin implements SettingsActions {
  settings!: GuidedCharacterSheetSettings;
  private store!: SourceStore;
  private sourceReader!: SourceReader;
  private sourceIndex!: SourceIndex;
  private configuration!: OfficialConfigurationContext;
  private sourceAdapter!: SourceStoreAdapter;
  private pluginDirectory!: string;
  private characterStore!: CharacterStore;
  private readonly operations = new OperationMutex();
  async onload(): Promise<void> {
    const saved = await this.loadData();
    try { this.settings = validateSettings({ ...DEFAULT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) }); } catch { this.settings = { ...DEFAULT_SETTINGS }; }
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error('This plugin requires Obsidian desktop storage.');
    const filesystem = adapter;
    this.pluginDirectory = resolvePluginDirectory(this.manifest, normalizePath(this.app.vault.configDir));
    this.sourceAdapter = createFileSystemAdapter(filesystem);
    this.store = new SourceStore(this.sourceAdapter, this.pluginDirectory);
    try { this.configuration = (await this.store.readConfiguration(this.request())).configuration; } catch { /* views report that the source snapshot must be repaired */ }
    this.sourceReader = createSourceReader(this.sourceAdapter, `${this.pluginDirectory}/sources`, this.configuration);
    this.sourceIndex = createSourceIndex(this.sourceAdapter, `${this.pluginDirectory}/sources`, {
      lookupAdapter: this.sourceAdapter,
      lookupPath: `${this.pluginDirectory}/source-uuid-lookup.json`,
      snapshot: () => this.store.readSnapshot(this.request()),
      configuration: this.configuration,
    });
    this.characterStore = new CharacterStore(this.app.vault, this.settings.characterFolder);
    this.registerView(CHARACTER_VIEW_TYPE, (leaf) => new CharacterView(leaf, this.characterStore, this.sourceReader, this.sourceIndex, this.configuration));
    this.addCommand({ id: 'create-new-character', name: 'Create new character', callback: () => { void this.createNewCharacter(); } });
    this.addCommand({ id: 'open-character-sheet', name: 'Open character sheet', callback: () => { void this.openCharacterSheet(); } });
    this.addSettingTab(new GuidedCharacterSheetSettingTab(this.app, this));
  }

  async createNewCharacter(name = 'New character'): Promise<void> {
    try {
      const snapshot = await this.store.readSnapshot(this.request());
      const file = await this.characterStore.create(name, snapshot);
      await this.openCharacterFile(file, 'create');
    } catch (error) { new Notice(`Create character failed: ${error instanceof Error ? error.message : String(error)}`); }
  }

  async openCharacterSheet(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (file !== null) {
      try { await this.characterStore.read(file); await this.openCharacterFile(file, 'open'); return; } catch { /* show the character picker below */ }
    }
    await this.openCharacterPicker();
  }

  private async openCharacterFile(file: import('obsidian').TFile, mode: 'create' | 'open'): Promise<void> {
    const leaf = this.app.workspace.getRightLeaf(false);
    if (leaf === null) throw new Error('No workspace leaf is available.');
    await leaf.setViewState({ type: CHARACTER_VIEW_TYPE, state: { mode, filePath: file.path, ...(mode === 'create' ? { newSession: true } : {}) }, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  private async openCharacterPicker(): Promise<void> {
    const leaf = this.app.workspace.getRightLeaf(false);
    if (leaf === null) throw new Error('No workspace leaf is available.');
    await leaf.setViewState({ type: CHARACTER_VIEW_TYPE, state: { mode: 'open' }, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }


  async downloadSources(): Promise<void> { return this.run('Download sources', async () => {
    const request = this.request();
    let notice: Notice | undefined;
    try {
      await refreshSourceSnapshot({
        request,
        operations: this.operations,
        store: this.store,
        requestJson: async (url) => (await requestUrl({ url })).json,
        fetchText: async (url) => (await requestUrl({ url })).text,
        fetchBytes: async (entry, snapshot) => (await requestUrl({ url: pinnedSourceUrl(request, snapshot.commit, entry) })).arrayBuffer,
        notify: (message) => new Notice(message),
        onProgress: (completed, total) => {
          if (notice === undefined) notice = new Notice(`Downloading sources: ${completed}/${total}`, 0);
          else notice.setMessage(`Downloading sources: ${completed}/${total}`);
        },
      });
      const configuration = (await this.store.readConfiguration(request)).configuration;
      const sourceReader = createSourceReader(this.sourceAdapter, `${this.pluginDirectory}/sources`, configuration);
      const sourceIndex = createSourceIndex(this.sourceAdapter, `${this.pluginDirectory}/sources`, { lookupAdapter: this.sourceAdapter, lookupPath: `${this.pluginDirectory}/source-uuid-lookup.json`, snapshot: () => this.store.readSnapshot(this.request()), configuration });
      this.configuration = configuration;
      this.sourceReader = sourceReader;
      this.sourceIndex = sourceIndex;
      for (const leaf of this.app.workspace.getLeavesOfType(CHARACTER_VIEW_TYPE)) {
        if (leaf.view instanceof CharacterView) leaf.view.replaceSourceRuntime(sourceReader, sourceIndex, configuration);
      }
    } finally { notice?.hide(); }
  }); }
  async compareWithOnline(): Promise<void> { return this.operations.run(() => this.run('Compare with online', async () => { const request = this.request(); const entries = await fetchSourceTree(request, async (url) => (await requestUrl({ url })).json); new Notice(formatComparisonNotice(await this.store.compare(request, entries))); })); }
  private request(): SourceTreeRequest { return { owner: this.settings.owner, repo: this.settings.repo, branch: this.settings.branch, prefix: 'packs/_source/' }; }
  private async run(name: string, action: () => Promise<void>): Promise<void> { try { await action(); } catch (error) { new Notice(`${name} failed: ${error instanceof Error ? error.message : String(error)}`); } }

  onunload(): void {}
}
