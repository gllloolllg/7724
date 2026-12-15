const times = [10, 30, 60, 90, 120, 180, 240, 300];
const characters = Array.from({ length: 31 }, (_, i) => i);
export const choices = {
  hide: [...times, 0],
  seek: times,
  add: characters,
  remove: characters,
  swap: [0, 1, 2, 3],
  penalty: [0, 5, 10, 20, 30, 50, 100],
};
