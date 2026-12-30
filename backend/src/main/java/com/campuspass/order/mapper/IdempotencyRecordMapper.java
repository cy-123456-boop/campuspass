package com.campuspass.order.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.order.entity.IdempotencyRecord;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IdempotencyRecordMapper extends BaseMapper<IdempotencyRecord> {

    @Select("SELECT * FROM idempotency_record WHERE user_id = #{userId} AND idem_key = #{idemKey}")
    IdempotencyRecord find(@Param("userId") Long userId, @Param("idemKey") String idemKey);

    /**
     * 当前读：并发同 key 撞唯一索引后，用加锁读拿到先到者已提交的记录（普通读在 RR 下可能看不到）。
     */
    @Select("SELECT * FROM idempotency_record WHERE user_id = #{userId} AND idem_key = #{idemKey} FOR UPDATE")
    IdempotencyRecord findForUpdate(@Param("userId") Long userId, @Param("idemKey") String idemKey);
}
