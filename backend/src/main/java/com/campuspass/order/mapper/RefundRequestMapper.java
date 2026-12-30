package com.campuspass.order.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.order.entity.RefundRequest;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface RefundRequestMapper extends BaseMapper<RefundRequest> {

    /**
     * 审核条件更新：只有当前状态等于 from 才改成 to，返回影响行数（1 成功 / 0 状态已变）。
     */
    @Update("UPDATE refund_request SET status = #{to}, reviewed_by = #{reviewedBy}, reviewed_at = NOW(), updated_at = NOW() WHERE id = #{id} AND status = #{from}")
    int updateStatusIf(@Param("id") Long id,
                       @Param("from") String from,
                       @Param("to") String to,
                       @Param("reviewedBy") Long reviewedBy);

    /**
     * 当前读：条件更新影响 0 行时拿最新已提交状态写 message。
     */
    @Select("SELECT * FROM refund_request WHERE id = #{id} FOR UPDATE")
    RefundRequest selectByIdForUpdate(@Param("id") Long id);
}
