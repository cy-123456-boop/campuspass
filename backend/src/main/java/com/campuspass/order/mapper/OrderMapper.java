package com.campuspass.order.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.order.entity.Order;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface OrderMapper extends BaseMapper<Order> {

    /**
     * 订单状态条件更新：只有当前状态等于 from 时才改成 to，返回影响行数（1 成功 / 0 状态已变）。
     */
    @Update("UPDATE orders SET status = #{to}, updated_at = NOW() WHERE id = #{id} AND status = #{from}")
    int updateStatusIf(@Param("id") Long id, @Param("from") String from, @Param("to") String to);

    /**
     * 当前读（加锁读）：绕过事务快照，拿到别人已提交的最新状态，用于状态冲突时写 message。
     */
    @Select("SELECT * FROM orders WHERE id = #{id} FOR UPDATE")
    Order selectByIdForUpdate(@Param("id") Long id);

    /**
     * 超时未付订单扫描：走 idx_status_created(status, created_at)，
     * 等值 status + 范围 created_at，且 ORDER BY created_at 可复用索引顺序（二级索引自带主键 id）。
     */
    @Select("SELECT id FROM orders WHERE status = 'PENDING_PAY' AND created_at < #{deadline} ORDER BY created_at LIMIT #{limit}")
    List<Long> findExpiredIds(@Param("deadline") LocalDateTime deadline, @Param("limit") int limit);
}
