declare module 'sql.js/dist/sql-asm.js' {
  interface Statement {
    bind(params: unknown[]): boolean;
    step(): boolean;
    getAsObject(): unknown;
    free(): void;
  }
  interface Database {
    run(sql: string, params?: unknown[]): void;
    exec(sql: string): unknown;
    prepare(sql: string): Statement;
    export(): Uint8Array;
  }
  export default function initSqlJs(): Promise<{ Database: new (data?: Uint8Array) => Database }>;
}
