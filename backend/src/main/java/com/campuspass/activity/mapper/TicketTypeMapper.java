package com.campuspass.activity.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.activity.entity.TicketType;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface TicketTypeMapper extends BaseMapper<TicketType> {

    /**
     * 条件更新：判断 remaining >= 1 和扣减在同一条 SQL 里，返回影响行数（1 成功 / 0 售罄）。
     */
    @Update("UPDATE ticket_type SET remaining = remaining - 1 WHERE id = #{id} AND remaining >= 1")
    int deductRemaining(@Param("id") Long id);

    /**
     * 取消订单时把库存加回 1 张（订单状态的条件更新成功后才调用，保证不会重复加）。
     */
    @Update("UPDATE ticket_type SET remaining = remaining + 1 WHERE id = #{id}")
    int restoreRemaining(@Param("id") Long id);
}
