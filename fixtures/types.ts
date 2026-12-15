import { List, UnrolledList } from '..';

const values = UnrolledList.fromArray([1, 2, 3]);
const list = List.of(...values);
const total: number = list.reduce((acc, n) => acc + n);
const smallest: number | undefined = list.min();
