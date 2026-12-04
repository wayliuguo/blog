import { BizError } from './biz-error';

describe('BizError', () => {
  it('保留状态码与消息供网关还原', () => {
    const error = new BizError(409, '库存不足');
    expect(error.getError()).toEqual({ status: 409, message: '库存不足' });
  });
});
