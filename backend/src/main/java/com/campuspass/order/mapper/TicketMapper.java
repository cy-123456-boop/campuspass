package com.campuspass.order.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.order.entity.Ticket;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface TicketMapper extends BaseMapper<Ticket> {

    @Select("SELECT * FROM ticket WHERE order_id = #{orderId}")
    Ticket findByOrderId(@Param("orderId") Long orderId);

    /**
     * 票状态条件更新：退款审核通过时 VALID → VOID，返回影响行数（1 成功 / 0 状态不符）。
     */
    @Update("UPDATE ticket SET status = #{to}, updated_at = NOW() WHERE order_id = #{orderId} AND status = #{from}")
    int updateStatusIf(@Param("orderId") Long orderId, @Param("from") String from, @Param("to") String to);

    /**
     * 核销条件更新：按票 id 把 VALID → USED，返回影响行数（1 成功 / 0 已被核销或作废）。
     */
    @Update("UPDATE ticket SET status = #{to}, updated_at = NOW() WHERE id = #{id} AND status = #{from}")
    int updateStatusByIdIf(@Param("id") Long id, @Param("from") String from, @Param("to") String to);

    /**
     * 当前读：票状态条件更新影响 0 行时拿最新已提交状态写 message。
     */
    @Select("SELECT * FROM ticket WHERE order_id = #{orderId} FOR UPDATE")
    Ticket findByOrderIdForUpdate(@Param("orderId") Long orderId);
}
