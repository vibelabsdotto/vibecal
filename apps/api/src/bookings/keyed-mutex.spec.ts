import { KeyedMutex } from './keyed-mutex';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('KeyedMutex', () => {
  it('runs tasks of one key strictly one after another', async () => {
    const mutex = new KeyedMutex();
    const log: string[] = [];
    const task = (name: string) => async () => {
      log.push(`${name}:start`);
      await tick();
      log.push(`${name}:end`);
      return name;
    };
    const results = await Promise.all([
      mutex.run('host', task('a')),
      mutex.run('host', task('b')),
    ]);
    expect(results).toEqual(['a', 'b']);
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end']);
    expect(mutex.size).toBe(0);
  });

  it('runs different keys concurrently and survives a failing task', async () => {
    const mutex = new KeyedMutex();
    const log: string[] = [];
    const failing = mutex.run('one', async () => {
      log.push('one:start');
      await tick();
      throw new Error('boom');
    });
    const other = mutex.run('two', () => {
      log.push('two:start');
      return Promise.resolve('two');
    });
    const next = mutex.run('one', () => Promise.resolve('after'));
    await expect(failing).rejects.toThrow('boom');
    await expect(other).resolves.toBe('two');
    await expect(next).resolves.toBe('after');
    expect(log.slice(0, 2)).toEqual(['one:start', 'two:start']);
  });
});
